#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <io.h>
#include <fcntl.h>
#include <wchar.h>
#include <windows.h>

#define API_VERSION 11
#define ERROR_SIZE 512
#define CHUNK_SAMPLES 80000
#define SAMPLE_RATE 16000

typedef unsigned int (__cdecl *version_fn)(void);
typedef void *(__cdecl *load_file_fn)(const char *, const char *, char *, size_t);
typedef int (__cdecl *set_para_file_fn)(void *, const char *, char *, size_t);
typedef void (__cdecl *set_threads_fn)(void *, unsigned int);
typedef void (__cdecl *asr_free_fn)(void *);
typedef void *(__cdecl *file_new_fn)(void *, const char *, unsigned int, char *, size_t);
typedef void (__cdecl *file_push_fn)(void *, const float *, size_t);
typedef void (__cdecl *file_finish_fn)(void *);
typedef const char *(__cdecl *file_next_fn)(void *);
typedef void (__cdecl *file_free_fn)(void *);
typedef void (__cdecl *file_set_context_fn)(void *, const char *, const char *, const char *, float);

typedef struct Buffer {
    char *data;
    size_t len;
    size_t cap;
} Buffer;

static void fail(const char *message) {
    fprintf(stderr, "tinyasr-native: %s\n", message);
    exit(1);
}

static void *xmalloc(size_t size) {
    void *p = malloc(size ? size : 1);
    if (!p) fail("out of memory");
    return p;
}

static void *xrealloc(void *ptr, size_t size) {
    void *p = realloc(ptr, size ? size : 1);
    if (!p) fail("out of memory");
    return p;
}

/* Windows gives us the command line as UTF-16. Convert paths to UTF-8 because the TinyASR
   C API expects UTF-8, including on machines where the ANSI code page cannot represent them. */
static char *wide_to_utf8(const wchar_t *wide) {
    int length = WideCharToMultiByte(CP_UTF8, 0, wide, -1, NULL, 0, NULL, NULL);
    char *out;
    if (length <= 0) fail("could not convert a path to UTF-8");
    out = (char *)xmalloc((size_t)length);
    if (WideCharToMultiByte(CP_UTF8, 0, wide, -1, out, length, NULL, NULL) <= 0)
        fail("could not convert a path to UTF-8");
    return out;
}

static wchar_t *wide_environment(const wchar_t *name) {
    DWORD needed = GetEnvironmentVariableW(name, NULL, 0);
    DWORD written;
    wchar_t *value;
    if (needed == 0) return NULL;
    value = (wchar_t *)xmalloc((size_t)needed * sizeof(wchar_t));
    written = GetEnvironmentVariableW(name, value, needed);
    if (written == 0 || written >= needed) {
        free(value);
        return NULL;
    }
    return value;
}

static char *environment_utf8(const wchar_t *name) {
    wchar_t *wide = wide_environment(name);
    char *text;
    if (!wide) return NULL;
    text = wide_to_utf8(wide);
    free(wide);
    return text;
}

static void buffer_init(Buffer *b) {
    b->data = NULL;
    b->len = 0;
    b->cap = 0;
}

static void buffer_clear(Buffer *b) {
    b->len = 0;
    if (b->data) b->data[0] = 0;
}

static void buffer_reserve(Buffer *b, size_t extra) {
    size_t needed;
    size_t cap;
    if (extra > (size_t)-1 - b->len - 1) fail("buffer too large");
    needed = b->len + extra + 1;
    if (needed <= b->cap) return;
    cap = b->cap ? b->cap : 64;
    while (cap < needed) {
        if (cap > ((size_t)-1) / 2) { cap = needed; break; }
        cap *= 2;
    }
    b->data = (char *)xrealloc(b->data, cap);
    b->cap = cap;
}

static void buffer_append(Buffer *b, const char *data, size_t len) {
    buffer_reserve(b, len);
    if (len) memcpy(b->data + b->len, data, len);
    b->len += len;
    b->data[b->len] = 0;
}

static void buffer_append_char(Buffer *b, char c) {
    buffer_reserve(b, 1);
    b->data[b->len++] = c;
    b->data[b->len] = 0;
}

static void buffer_append_codepoint(Buffer *b, uint32_t cp) {
    char out[4];
    size_t n;
    if (cp < 0x80) {
        out[0] = (char)cp; n = 1;
    } else if (cp < 0x800) {
        out[0] = (char)(0xC0 | (cp >> 6));
        out[1] = (char)(0x80 | (cp & 0x3F));
        n = 2;
    } else if (cp < 0x10000) {
        out[0] = (char)(0xE0 | (cp >> 12));
        out[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
        out[2] = (char)(0x80 | (cp & 0x3F));
        n = 3;
    } else {
        out[0] = (char)(0xF0 | (cp >> 18));
        out[1] = (char)(0x80 | ((cp >> 12) & 0x3F));
        out[2] = (char)(0x80 | ((cp >> 6) & 0x3F));
        out[3] = (char)(0x80 | (cp & 0x3F));
        n = 4;
    }
    buffer_append(b, out, n);
}

typedef struct JsonReader {
    const unsigned char *text;
    size_t length;
    size_t position;
} JsonReader;

static void json_fail(const char *message) {
    fail(message);
}

static void json_whitespace(JsonReader *r) {
    while (r->position < r->length) {
        unsigned char c = r->text[r->position];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') r->position++;
        else break;
    }
}

static int json_peek(JsonReader *r) {
    json_whitespace(r);
    if (r->position >= r->length) json_fail("unexpected end of JSON");
    return r->text[r->position];
}

static void json_expect(JsonReader *r, int expected) {
    json_whitespace(r);
    if (r->position >= r->length || r->text[r->position] != expected)
        json_fail("unexpected JSON token");
    r->position++;
}

static int hex_digit(int c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static uint32_t json_hex4(JsonReader *r) {
    int i, d;
    uint32_t value = 0;
    if (r->position + 4 > r->length) json_fail("invalid JSON unicode escape");
    for (i = 0; i < 4; i++) {
        d = hex_digit(r->text[r->position + i]);
        if (d < 0) json_fail("invalid JSON unicode escape");
        value = value * 16 + (uint32_t)d;
    }
    r->position += 4;
    return value;
}

static void json_skip_string(JsonReader *r) {
    unsigned char c;
    if (r->position >= r->length || r->text[r->position] != '"') json_fail("expected a JSON string");
    r->position++;
    while (r->position < r->length) {
        c = r->text[r->position++];
        if (c == '"') return;
        if (c == '\\') {
            if (r->position >= r->length) break;
            c = r->text[r->position++];
            if (c == 'u') {
                if (r->position + 4 > r->length) json_fail("invalid JSON unicode escape");
                r->position += 4;
            }
        }
    }
    json_fail("unterminated JSON string");
}

static void json_string(JsonReader *r, Buffer *out) {
    unsigned char c;
    int esc;
    uint32_t high, low, cp;
    json_whitespace(r);
    if (r->position >= r->length || r->text[r->position] != '"') json_fail("expected a JSON string");
    r->position++;
    while (r->position < r->length) {
        c = r->text[r->position++];
        if (c == '"') return;
        if (c != '\\') {
            buffer_append_char(out, (char)c);
            continue;
        }
        if (r->position >= r->length) break;
        esc = r->text[r->position++];
        switch (esc) {
            case '"': buffer_append_char(out, '"'); break;
            case '\\': buffer_append_char(out, '\\'); break;
            case '/': buffer_append_char(out, '/'); break;
            case 'b': buffer_append_char(out, '\b'); break;
            case 'f': buffer_append_char(out, '\f'); break;
            case 'n': buffer_append_char(out, '\n'); break;
            case 'r': buffer_append_char(out, '\r'); break;
            case 't': buffer_append_char(out, '\t'); break;
            case 'u': {
                high = json_hex4(r);
                if (high >= 0xD800 && high <= 0xDBFF) {
                    if (r->position + 6 <= r->length && r->text[r->position] == '\\' && r->text[r->position + 1] == 'u') {
                        size_t saved = r->position;
                        r->position += 2;
                        low = json_hex4(r);
                        if (low >= 0xDC00 && low <= 0xDFFF) {
                            cp = 0x10000 + ((high - 0xD800) << 10) + (low - 0xDC00);
                            buffer_append_codepoint(out, cp);
                        } else {
                            r->position = saved;
                            buffer_append_codepoint(out, 0xFFFD);
                        }
                    } else {
                        buffer_append_codepoint(out, 0xFFFD);
                    }
                } else if (high >= 0xDC00 && high <= 0xDFFF) {
                    buffer_append_codepoint(out, 0xFFFD);
                } else {
                    buffer_append_codepoint(out, high);
                }
                break;
            }
            default: buffer_append_char(out, (char)esc); break;
        }
    }
    json_fail("unterminated JSON string");
}

static int json_bool(JsonReader *r) {
    json_whitespace(r);
    if (r->position + 4 <= r->length && memcmp(r->text + r->position, "true", 4) == 0) {
        r->position += 4;
        return 1;
    }
    if (r->position + 5 <= r->length && memcmp(r->text + r->position, "false", 5) == 0) {
        r->position += 5;
        return 0;
    }
    json_fail("expected a JSON boolean");
    return 0;
}

static int json_delimiter(unsigned char c) {
    return c == ',' || c == '}' || c == ']' || c == ' ' || c == '\r' || c == '\n' || c == '\t';
}

static void json_skip_value(JsonReader *r) {
    int depth = 0;
    unsigned char c;
    json_whitespace(r);
    if (r->position >= r->length) return;
    c = r->text[r->position];
    if (c == '"') { json_skip_string(r); return; }
    if (c == '{' || c == '[') {
        while (r->position < r->length) {
            c = r->text[r->position++];
            if (c == '"') { r->position--; json_skip_string(r); }
            else if (c == '{' || c == '[') depth++;
            else if (c == '}' || c == ']') {
                depth--;
                if (depth == 0) break;
            }
        }
        return;
    }
    while (r->position < r->length && !json_delimiter(r->text[r->position])) r->position++;
}

static int only_newlines(const Buffer *b) {
    size_t i;
    for (i = 0; i < b->len; i++) if (b->data[i] != '\n') return 0;
    return 1;
}

static void parse_piece(const char *json, Buffer *out) {
    JsonReader r;
    Buffer key, text, line_break;
    int has_text, join;
    size_t json_length = strlen(json);
    r.text = (const unsigned char *)json;
    r.length = json_length;
    r.position = 0;
    buffer_init(&key);
    buffer_init(&text);
    buffer_init(&line_break);
    json_expect(&r, '[');
    if (json_peek(&r) == ']') {
        json_expect(&r, ']');
        free(key.data); free(text.data); free(line_break.data);
        return;
    }
    for (;;) {
        json_expect(&r, '{');
        has_text = 0;
        join = 0;
        for (;;) {
            if (json_peek(&r) == '}') { json_expect(&r, '}'); break; }
            buffer_clear(&key);
            json_string(&r, &key);
            json_expect(&r, ':');
            if (strcmp(key.data, "text") == 0) {
                buffer_clear(&text);
                json_string(&r, &text);
                has_text = 1;
            } else if (strcmp(key.data, "join") == 0) {
                join = json_bool(&r);
            } else {
                json_skip_value(&r);
            }
            if (json_peek(&r) == ',') { json_expect(&r, ','); continue; }
            json_expect(&r, '}');
            break;
        }
        if (has_text) {
            if (only_newlines(&text)) {
                buffer_clear(&line_break);
                buffer_append(&line_break, text.data, text.len);
            } else {
                if (line_break.len > 0) buffer_append(out, line_break.data, line_break.len);
                else if (!join) buffer_append_char(out, ' ');
                buffer_append(out, text.data, text.len);
                buffer_clear(&line_break);
            }
        }
        if (json_peek(&r) == ',') { json_expect(&r, ','); continue; }
        json_expect(&r, ']');
        break;
    }
    free(key.data); free(text.data); free(line_break.data);
}

static unsigned char *read_all_stdin(size_t *length) {
    size_t cap = 1 << 16;
    size_t len = 0;
    unsigned char *data = (unsigned char *)xmalloc(cap);
    for (;;) {
        size_t got;
        if (len == cap) {
            if (cap > ((size_t)-1) / 2) fail("input too large");
            cap *= 2;
            data = (unsigned char *)xrealloc(data, cap);
        }
        got = fread(data + len, 1, cap - len, stdin);
        len += got;
        if (got == 0) {
            if (ferror(stdin)) fail("could not read stdin");
            break;
        }
    }
    *length = len;
    return data;
}

static uint16_t read_u16(const unsigned char *p) {
    return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static uint32_t read_u32(const unsigned char *p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static char *read_error_text(char *error) {
    char *start = error;
    size_t len;
    error[ERROR_SIZE - 1] = 0;
    while (*start == ' ' || *start == '\t' || *start == '\r' || *start == '\n') start++;
    len = strlen(start);
    while (len > 0 && (start[len - 1] == ' ' || start[len - 1] == '\t' || start[len - 1] == '\r' || start[len - 1] == '\n')) {
        start[--len] = 0;
    }
    return start;
}

static void format_seconds(double value, char *out) {
    char buf[64];
    int precision;
    int has_marker = 0;
    size_t i, length;
    for (precision = 1; precision <= 17; precision++) {
        sprintf(buf, "%.*g", precision, value);
        if (strtod(buf, NULL) == value) break;
    }
    if (precision > 17) sprintf(buf, "%.17g", value);
    length = strlen(buf);
    for (i = 0; i < length; i++) if (buf[i] == '.' || buf[i] == 'e' || buf[i] == 'E') { has_marker = 1; break; }
    if (!has_marker) strcat(buf, ".0");
    strcpy(out, buf);
}

int wmain(int argc, wchar_t **argv) {
    HMODULE module;
    wchar_t *wide_dll_path;
    version_fn get_version;
    load_file_fn load_file;
    set_para_file_fn set_para_file;
    set_threads_fn set_threads;
    asr_free_fn asr_free;
    file_new_fn file_new;
    file_push_fn file_push;
    file_finish_fn file_finish;
    file_next_fn file_next;
    file_free_fn file_free;
    file_set_context_fn file_set_context;
    const char *language;
    const char *model;
    const char *vad;
    const char *paragraph;
    char *error;
    char *context_title;
    char *context_description;
    int has_context;
    char *debug_value;
    void *handle = NULL;
    void *file = NULL;
    unsigned int threads;
    SYSTEM_INFO system_info;
    unsigned char *wav;
    size_t wav_length;
    int format = 0, channels = 0, rate = 0, bits = 0;
    long data_start = -1;
    long data_size = 0;
    size_t position;
    size_t count;
    size_t start;
    float *chunk;
    Buffer all;
    char seconds[64];
    char *text;
    size_t text_length;
    FILE *output;

    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    if (argc < 4) {
        fprintf(stderr, "usage: tinyasr-native <language> <model.tzf> <vad.onnx> [paragraph.tpar|-] [threads]\n");
        return 2;
    }
    language = wide_to_utf8(argv[1]);
    model = wide_to_utf8(argv[2]);
    vad = wide_to_utf8(argv[3]);
    paragraph = (argc > 4 && wcscmp(argv[4], L"-") != 0) ? wide_to_utf8(argv[4]) : NULL;
    GetSystemInfo(&system_info);
    threads = system_info.dwNumberOfProcessors;
    if (threads > 4) threads = 4;
    if (threads == 0) threads = 1;
    if (argc > 5) {
        char *threads_text = wide_to_utf8(argv[5]);
        char *end = NULL;
        unsigned long parsed = strtoul(threads_text, &end, 10);
        if (end == threads_text || *end != 0) fail("invalid thread count");
        threads = (unsigned int)parsed;
        free(threads_text);
    }

    wide_dll_path = wide_environment(L"TINYASR_DLL");
    if (wide_dll_path && *wide_dll_path) module = LoadLibraryExW(wide_dll_path, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
    else module = LoadLibraryA("tinyasr.dll");
    if (!module) {
        char message[160];
        sprintf(message, "could not load tinyasr.dll (Windows error %lu)", (unsigned long)GetLastError());
        fail(message);
    }
    get_version = (version_fn)GetProcAddress(module, "tinyasr_version");
    load_file = (load_file_fn)GetProcAddress(module, "tinyasr_load_file");
    set_para_file = (set_para_file_fn)GetProcAddress(module, "tinyasr_set_para_file");
    set_threads = (set_threads_fn)GetProcAddress(module, "tinyasr_set_threads");
    asr_free = (asr_free_fn)GetProcAddress(module, "tinyasr_free");
    file_new = (file_new_fn)GetProcAddress(module, "tinyasr_file_new");
    file_push = (file_push_fn)GetProcAddress(module, "tinyasr_file_push");
    file_finish = (file_finish_fn)GetProcAddress(module, "tinyasr_file_finish");
    file_next = (file_next_fn)GetProcAddress(module, "tinyasr_file_next");
    file_free = (file_free_fn)GetProcAddress(module, "tinyasr_file_free");
    file_set_context = (file_set_context_fn)GetProcAddress(module, "tinyasr_file_set_context");
    if (!get_version || !load_file || !set_para_file || !set_threads || !asr_free ||
        !file_new || !file_push || !file_finish || !file_next || !file_free || !file_set_context) {
        fail("tinyasr.dll does not export the expected C API");
    }
    if (get_version() != API_VERSION) {
        char message[96];
        sprintf(message, "unexpected tinyasr C API version %lu", (unsigned long)get_version());
        fail(message);
    }

    context_title = environment_utf8(L"TINYASR_CONTEXT_TITLE");
    context_description = environment_utf8(L"TINYASR_CONTEXT_DESCRIPTION");
    has_context = (context_title && context_title[0]) || (context_description && context_description[0]);
    debug_value = environment_utf8(L"TINYASR_DEBUG");
    if (debug_value && debug_value[0] && strcmp(debug_value, "0") != 0) {
        fprintf(stderr, "tinyasr-native: context=%s beam=%d\n", has_context ? "on" : "off", has_context ? 4 : 1);
    }
    free(debug_value);

    error = (char *)xmalloc(ERROR_SIZE);
    memset(error, 0, ERROR_SIZE);
    handle = load_file(model, vad, error, ERROR_SIZE);
    if (!handle) {
        fprintf(stderr, "tinyasr-native: could not load model: %s\n", read_error_text(error));
        return 1;
    }
    if (paragraph) {
        memset(error, 0, ERROR_SIZE);
        if (set_para_file(handle, paragraph, error, ERROR_SIZE) == 0) {
            fprintf(stderr, "tinyasr-native: could not load paragraph model: %s\n", read_error_text(error));
            asr_free(handle);
            return 1;
        }
    }
    set_threads(handle, threads);
    memset(error, 0, ERROR_SIZE);
    file = file_new(handle, language, has_context ? 4 : 1, error, ERROR_SIZE);
    if (!file) {
        fprintf(stderr, "tinyasr-native: could not start recognition: %s\n", read_error_text(error));
        asr_free(handle);
        return 1;
    }
    if (has_context) {
        file_set_context(file,
                         context_title && context_title[0] ? context_title : NULL,
                         context_description && context_description[0] ? context_description : NULL,
                         NULL, 0.0f);
    }

    wav = read_all_stdin(&wav_length);
    if (wav_length < 44 || memcmp(wav, "RIFF", 4) != 0 || memcmp(wav + 8, "WAVE", 4) != 0)
        fail("stdin is not a RIFF/WAVE file");
    position = 12;
    while (position + 8 <= wav_length) {
        uint32_t chunk_size;
        size_t chunk_data;
        if (memcmp(wav + position, "fmt ", 4) == 0) {
            chunk_size = read_u32(wav + position + 4);
            chunk_data = position + 8;
            if (chunk_data + chunk_size > wav_length) chunk_size = (uint32_t)(wav_length - chunk_data);
            if (chunk_size >= 16) {
                format = read_u16(wav + chunk_data);
                channels = read_u16(wav + chunk_data + 2);
                rate = (int)read_u32(wav + chunk_data + 4);
                bits = read_u16(wav + chunk_data + 14);
            }
        } else if (memcmp(wav + position, "data", 4) == 0) {
            chunk_size = read_u32(wav + position + 4);
            chunk_data = position + 8;
            if (chunk_data + chunk_size > wav_length) chunk_size = (uint32_t)(wav_length - chunk_data);
            data_start = (long)chunk_data;
            data_size = (long)chunk_size;
        } else {
            chunk_size = read_u32(wav + position + 4);
            chunk_data = position + 8;
            if (chunk_data + chunk_size > wav_length) chunk_size = (uint32_t)(wav_length - chunk_data);
        }
        position = chunk_data + chunk_size + (chunk_size & 1);
    }
    if (data_start < 0 || data_size <= 0) fail("WAV file has no audio data");
    if (format != 1 || channels != 1 || rate != SAMPLE_RATE || bits != 16) {
        char message[200];
        sprintf(message, "expected 16 kHz mono PCM16 WAV, got format=%d channels=%d rate=%d bits=%d", format, channels, rate, bits);
        fail(message);
    }
    count = (size_t)data_size / 2;
    buffer_init(&all);
    chunk = (float *)xmalloc(CHUNK_SAMPLES * sizeof(float));
    for (start = 0; start < count; start += CHUNK_SAMPLES) {
        size_t chunk_count = count - start;
        size_t i;
        if (chunk_count > CHUNK_SAMPLES) chunk_count = CHUNK_SAMPLES;
        for (i = 0; i < chunk_count; i++) {
            int16_t sample = (int16_t)read_u16(wav + data_start + (start + i) * 2);
            chunk[i] = (float)sample / 32768.0f;
        }
        file_push(file, chunk, chunk_count);
        for (;;) {
            const char *piece = file_next(file);
            if (!piece) break;
            parse_piece(piece, &all);
        }
    }
    file_finish(file);
    for (;;) {
        const char *piece = file_next(file);
        if (!piece) break;
        parse_piece(piece, &all);
    }

    text = all.data ? all.data : (char *)"";
    text_length = all.len;
    while (text_length > 0 && (text[0] == ' ' || text[0] == '\t' || text[0] == '\r' || text[0] == '\n' || text[0] == '\v' || text[0] == '\f')) {
        text++;
        text_length--;
    }
    while (text_length > 0) {
        char c = text[text_length - 1];
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\v' || c == '\f') text_length--;
        else break;
    }
    format_seconds((double)count / (double)SAMPLE_RATE, seconds);
    output = stdout;
    fprintf(output, "{\"text\":\"");
    {
        size_t i;
        for (i = 0; i < text_length; i++) {
            unsigned char c = (unsigned char)text[i];
            switch (c) {
                case '"': fputs("\\\"", output); break;
                case '\\': fputs("\\\\", output); break;
                case '\b': fputs("\\b", output); break;
                case '\f': fputs("\\f", output); break;
                case '\n': fputs("\\n", output); break;
                case '\r': fputs("\\r", output); break;
                case '\t': fputs("\\t", output); break;
                default:
                    if (c < 0x20) fprintf(output, "\\u%04x", (unsigned int)c);
                    else fputc(c, output);
                    break;
            }
        }
    }
    fprintf(output, "\",\"language\":\"");
    {
        const unsigned char *p = (const unsigned char *)language;
        while (*p) {
            unsigned char c = *p++;
            if (c == '"') fputs("\\\"", output);
            else if (c == '\\') fputs("\\\\", output);
            else if (c == '\b') fputs("\\b", output);
            else if (c == '\f') fputs("\\f", output);
            else if (c == '\n') fputs("\\n", output);
            else if (c == '\r') fputs("\\r", output);
            else if (c == '\t') fputs("\\t", output);
            else if (c < 0x20) fprintf(output, "\\u%04x", (unsigned int)c);
            else fputc(c, output);
        }
    }
    fprintf(output, "\",\"audio_seconds\":%s}\n", seconds);
    fflush(output);

    free(chunk);
    free(wav);
    free(all.data);
    free(error);
    free((void *)language);
    free((void *)model);
    free((void *)vad);
    if (paragraph) free((void *)paragraph);
    if (wide_dll_path) free(wide_dll_path);
    file_free(file);
    asr_free(handle);
    FreeLibrary(module);
    return 0;
}
