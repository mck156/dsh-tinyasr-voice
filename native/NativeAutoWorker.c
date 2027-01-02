#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <io.h>
#include <fcntl.h>
#include <wchar.h>
#include <windows.h>
#include <math.h>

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


#define FRAME_SAMPLES 320
#define DETECTION_WINDOW (60 * SAMPLE_RATE)
#define MAX_CANDIDATES 32
#define MAX_MODELS 16
#define MAX_SPEECH_SECONDS 8.0

typedef void *(__cdecl *tinylid_load_fn)(const char *, size_t);
typedef void (__cdecl *tinylid_free_fn)(void *);
typedef int (__cdecl *tinylid_set_vad_fn)(void *, const char *, size_t);
typedef void (__cdecl *tinylid_set_threads_fn)(void *, unsigned int);
typedef int (__cdecl *tinylid_detect_fn)(void *, const float *, size_t, const char *, char *, size_t, float *);

typedef struct Region {
    size_t start;
    size_t end;
} Region;

typedef struct Window {
    size_t start;
    size_t end;
} Window;

typedef struct Span {
    size_t start;
    size_t end;
    char *language;
} Span;

typedef struct Candidate {
    char *language;
    char *model;
} Candidate;

typedef struct ModelEntry {
    char *path;
    void *handle;
    unsigned long last_use;
} ModelEntry;

static Candidate g_candidates[MAX_CANDIDATES];
static int g_candidate_count = 0;
static char *g_candidate_csv = NULL;
static const char *g_vad_path = NULL;
static const char *g_tinylid_path = NULL;
static const char *g_paragraph_path = NULL;
static unsigned int g_threads = 4;
static int g_max_models = 4;
static ModelEntry g_model_cache[MAX_MODELS];
static int g_model_count = 0;
static unsigned long g_use_clock = 0;
/* Optional diagnostics: TINYASR_DEBUG=1 logs per-window language decisions to stderr. */
static int g_debug = 0;
static char *g_context_title = NULL;
static char *g_context_description = NULL;
static int g_has_context = 0;

static version_fn g_version;
static load_file_fn g_load_file;
static set_para_file_fn g_set_para_file;
static set_threads_fn g_set_threads;
static asr_free_fn g_asr_free;
static file_new_fn g_file_new;
static file_push_fn g_file_push;
static file_finish_fn g_file_finish;
static file_next_fn g_file_next;
static file_free_fn g_file_free;
static file_set_context_fn g_file_set_context;

static tinylid_load_fn g_tinylid_load;
static tinylid_free_fn g_tinylid_free;
static tinylid_set_vad_fn g_tinylid_set_vad;
static tinylid_set_threads_fn g_tinylid_set_threads;
static tinylid_detect_fn g_tinylid_detect;

static void *g_lid = NULL;
static int g_lid_attempted = 0;

static char *xstrdup(const char *text) {
    size_t length = strlen(text);
    char *copy = (char *)xmalloc(length + 1);
    memcpy(copy, text, length + 1);
    return copy;
}

static wchar_t *utf8_to_wide(const char *text) {
    int length = MultiByteToWideChar(CP_UTF8, 0, text, -1, NULL, 0);
    wchar_t *out;
    if (length <= 0) fail("could not convert a path to UTF-16");
    out = (wchar_t *)xmalloc((size_t)length * sizeof(wchar_t));
    if (MultiByteToWideChar(CP_UTF8, 0, text, -1, out, length) <= 0)
        fail("could not convert a path to UTF-16");
    return out;
}

static unsigned char *read_file_bytes(const char *path, size_t *out_length) {
    wchar_t *wide = utf8_to_wide(path);
    HANDLE handle;
    DWORD size;
    size_t length;
    size_t got = 0;
    unsigned char *data;
    DWORD error;
    handle = CreateFileW(wide, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                         NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (handle == INVALID_HANDLE_VALUE) {
        error = GetLastError();
        free(wide);
        fprintf(stderr, "tinyasr-native: could not open %s (Windows error %lu)\n", path, (unsigned long)error);
        exit(1);
    }
    free(wide);
    size = GetFileSize(handle, NULL);
    if (size == INVALID_FILE_SIZE) {
        CloseHandle(handle);
        fail("could not get the size of an input file");
    }
    length = (size_t)size;
    data = (unsigned char *)xmalloc(length ? length : 1);
    while (got < length) {
        DWORD want = (DWORD)((length - got) > 0x7fffffff ? 0x7fffffff : (length - got));
        DWORD read_now = 0;
        if (!ReadFile(handle, data + got, want, &read_now, NULL) || read_now == 0) {
            error = GetLastError();
            CloseHandle(handle);
            free(data);
            fprintf(stderr, "tinyasr-native: could not read %s (Windows error %lu)\n", path, (unsigned long)error);
            exit(1);
        }
        got += read_now;
    }
    CloseHandle(handle);
    *out_length = length;
    return data;
}

static double environment_double(const wchar_t *name, double fallback) {
    wchar_t *wide = wide_environment(name);
    char *text;
    char *end;
    double value;
    if (!wide) return fallback;
    text = wide_to_utf8(wide);
    free(wide);
    value = strtod(text, &end);
    while (*end == ' ' || *end == '\t' || *end == '\r' || *end == '\n') end++;
    if (end == text || *end != 0) {
        free(text);
        fail("invalid numeric environment variable");
    }
    free(text);
    return value;
}

static int environment_positive_int(const wchar_t *name, int fallback) {
    wchar_t *wide = wide_environment(name);
    char *text;
    char *end;
    long value;
    if (!wide) return fallback;
    text = wide_to_utf8(wide);
    free(wide);
    value = strtol(text, &end, 10);
    while (*end == ' ' || *end == '\t' || *end == '\r' || *end == '\n') end++;
    if (end == text || *end != 0 || value < 1 || value > 1000) {
        free(text);
        fail("invalid numeric environment variable");
    }
    free(text);
    return (int)value;
}

static int is_blank(char c) {
    return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\v' || c == '\f';
}

static void trim_buffer(Buffer *b) {
    size_t start = 0;
    size_t end = b->len;
    while (start < end && is_blank(b->data[start])) start++;
    while (end > start && is_blank(b->data[end - 1])) end--;
    if (start > 0) memmove(b->data, b->data + start, end - start);
    b->len = end - start;
    if (b->data) b->data[b->len] = 0;
}

static int compare_double(const void *left, const void *right) {
    double a = *(const double *)left;
    double b = *(const double *)right;
    return (a > b) - (a < b);
}

static double percentile_value(const double *sorted, size_t count, double percent) {
    double position;
    size_t lower;
    size_t upper;
    double weight;
    if (count == 0) return 0.0;
    position = (double)(count - 1) * percent / 100.0;
    lower = (size_t)position;
    upper = lower;
    weight = position - (double)lower;
    if (weight > 0.0) upper = lower + 1;
    if (upper >= count) {
        upper = count - 1;
        weight = 0.0;
    }
    return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

static int build_speech_regions(const float *audio, size_t sample_count, double pad_seconds, Region **out_regions) {
    size_t frame_count = sample_count / FRAME_SAMPLES;
    double *rms;
    double *sorted;
    unsigned char *active;
    double p10;
    double p95;
    double threshold;
    Region *regions = NULL;
    size_t region_count = 0;
    size_t region_capacity = 0;
    long pad_samples = (long)(pad_seconds * (double)SAMPLE_RATE);
    size_t i;
    size_t j;
    size_t k;
    *out_regions = NULL;
    if (frame_count == 0) return 0;
    rms = (double *)xmalloc(frame_count * sizeof(double));
    sorted = (double *)xmalloc(frame_count * sizeof(double));
    active = (unsigned char *)xmalloc(frame_count);
    for (i = 0; i < frame_count; i++) {
        double sum = 0.0;
        const float *frame = audio + i * FRAME_SAMPLES;
        for (k = 0; k < FRAME_SAMPLES; k++) {
            double value = (double)frame[k];
            sum += value * value;
        }
        rms[i] = sqrt(sum / (double)FRAME_SAMPLES + 1e-12);
    }
    memcpy(sorted, rms, frame_count * sizeof(double));
    qsort(sorted, frame_count, sizeof(double), compare_double);
    p10 = percentile_value(sorted, frame_count, 10.0);
    p95 = percentile_value(sorted, frame_count, 95.0);
    threshold = p95 * 0.06;
    if (p10 * 3.0 > threshold) threshold = p10 * 3.0;
    if (0.002 > threshold) threshold = 0.002;
    for (i = 0; i < frame_count; i++) active[i] = (unsigned char)(rms[i] > threshold);
    /* Fill short silence gaps, exactly like the legacy Python worker's speech_regions(). */
    i = 0;
    while (i < frame_count) {
        if (!active[i]) {
            j = i;
            while (j < frame_count && !active[j]) j++;
            if (j - i <= 15 && i > 0 && j < frame_count) {
                for (k = i; k < j; k++) active[k] = 1;
            }
            i = j;
        } else {
            i++;
        }
    }
    i = 0;
    while (i < frame_count) {
        if (active[i]) {
            long start_sample;
            long end_sample;
            size_t start;
            size_t end;
            j = i;
            while (j < frame_count && active[j]) j++;
            if ((double)(j - i) * (double)FRAME_SAMPLES >= 0.15 * (double)SAMPLE_RATE) {
                start_sample = (long)(i * FRAME_SAMPLES) - pad_samples;
                end_sample = (long)(j * FRAME_SAMPLES) + pad_samples;
                if (start_sample < 0) start_sample = 0;
                if (end_sample > (long)sample_count) end_sample = (long)sample_count;
                start = (size_t)start_sample;
                end = (size_t)end_sample;
                if (region_count > 0 && start <= regions[region_count - 1].end) {
                    if (end > regions[region_count - 1].end) regions[region_count - 1].end = end;
                } else {
                    if (region_count == region_capacity) {
                        region_capacity = region_capacity ? region_capacity * 2 : 8;
                        regions = (Region *)xrealloc(regions, region_capacity * sizeof(Region));
                    }
                    regions[region_count].start = start;
                    regions[region_count].end = end;
                    region_count++;
                }
            }
            i = j;
        } else {
            i++;
        }
    }
    free(rms);
    free(sorted);
    free(active);
    *out_regions = regions;
    return (int)region_count;
}

static int build_windows(const Region *regions, size_t region_count, double lang_gap_s, Window **out_windows) {
    Window *windows;
    size_t window_count = 0;
    size_t current_start;
    size_t current_end;
    size_t i;
    *out_windows = NULL;
    if (region_count == 0) return 0;
    windows = (Window *)xmalloc(region_count * sizeof(Window));
    current_start = regions[0].start;
    current_end = regions[0].end;
    for (i = 1; i < region_count; i++) {
        double gap = ((double)regions[i].start - (double)current_end) / (double)SAMPLE_RATE;
        double duration = ((double)regions[i].end - (double)current_start) / (double)SAMPLE_RATE;
        if (gap >= lang_gap_s || duration > MAX_SPEECH_SECONDS) {
            windows[window_count].start = current_start;
            windows[window_count].end = current_end;
            window_count++;
            current_start = regions[i].start;
            current_end = regions[i].end;
        } else {
            current_end = regions[i].end;
        }
    }
    windows[window_count].start = current_start;
    windows[window_count].end = current_end;
    window_count++;
    *out_windows = windows;
    return (int)window_count;
}

static int find_candidate(const char *language) {
    int i;
    for (i = 0; i < g_candidate_count; i++) {
        if (strcmp(g_candidates[i].language, language) == 0) return i;
    }
    return -1;
}

static void *load_model_for(const char *language) {
    Candidate *candidate;
    int index = find_candidate(language);
    int slot = -1;
    int i;
    char error[ERROR_SIZE];
    void *handle;
    if (index < 0) fail("language identification returned a language without a model");
    candidate = &g_candidates[index];
    for (i = 0; i < g_model_count; i++) {
        if (strcmp(g_model_cache[i].path, candidate->model) == 0) {
            g_model_cache[i].last_use = ++g_use_clock;
            return g_model_cache[i].handle;
        }
    }
    if (g_model_count < g_max_models) {
        slot = g_model_count;
        g_model_count++;
    } else {
        slot = 0;
        for (i = 1; i < g_model_count; i++) {
            if (g_model_cache[i].last_use < g_model_cache[slot].last_use) slot = i;
        }
    }
    if (g_model_cache[slot].handle) {
        g_asr_free(g_model_cache[slot].handle);
        free(g_model_cache[slot].path);
        g_model_cache[slot].handle = NULL;
        g_model_cache[slot].path = NULL;
    }
    memset(error, 0, sizeof(error));
    handle = g_load_file(candidate->model, g_vad_path, error, sizeof(error));
    if (!handle) {
        fprintf(stderr, "tinyasr-native: could not load model %s: %s\n", candidate->model, read_error_text(error));
        exit(1);
    }
    if (g_paragraph_path) {
        memset(error, 0, sizeof(error));
        if (g_set_para_file(handle, g_paragraph_path, error, sizeof(error)) == 0) {
            fprintf(stderr, "tinyasr-native: could not load paragraph model: %s\n", read_error_text(error));
            g_asr_free(handle);
            exit(1);
        }
    }
    g_set_threads(handle, g_threads);
    g_model_cache[slot].path = xstrdup(candidate->model);
    g_model_cache[slot].handle = handle;
    g_model_cache[slot].last_use = ++g_use_clock;
    return handle;
}

static void drain_pieces(void *file, Buffer *out) {
    for (;;) {
        const char *piece = g_file_next(file);
        if (!piece) break;
        parse_piece(piece, out);
    }
}

static char *transcribe_span(const float *samples, size_t sample_count, const char *language) {
    void *handle = load_model_for(language);
    char error[ERROR_SIZE];
    void *file;
    Buffer out;
    size_t start;
    buffer_init(&out);
    memset(error, 0, sizeof(error));
    file = g_file_new(handle, language, g_has_context ? 4 : 1, error, sizeof(error));
    if (!file) {
        fprintf(stderr, "tinyasr-native: could not start recognition: %s\n", read_error_text(error));
        exit(1);
    }
    if (g_has_context) {
        g_file_set_context(file,
                           g_context_title && g_context_title[0] ? g_context_title : NULL,
                           g_context_description && g_context_description[0] ? g_context_description : NULL,
                           NULL, 0.0f);
    }
    for (start = 0; start < sample_count; start += CHUNK_SAMPLES) {
        size_t count = sample_count - start;
        if (count > CHUNK_SAMPLES) count = CHUNK_SAMPLES;
        g_file_push(file, samples + start, count);
        drain_pieces(file, &out);
    }
    g_file_finish(file);
    drain_pieces(file, &out);
    g_file_free(file);
    trim_buffer(&out);
    if (!out.data) return xstrdup("");
    return out.data;
}

static void ensure_lid(void) {
    unsigned char *data;
    size_t length;
    if (g_lid_attempted) return;
    g_lid_attempted = 1;
    if (!g_tinylid_load || !g_tinylid_set_vad || !g_tinylid_set_threads || !g_tinylid_detect)
        fail("tinyasr.dll does not export the expected language identification API");
    data = read_file_bytes(g_tinylid_path, &length);
    g_lid = g_tinylid_load((const char *)data, length);
    free(data);
    if (!g_lid) fail("could not load the language identification model");
    data = read_file_bytes(g_vad_path, &length);
    if (g_tinylid_set_vad(g_lid, (const char *)data, length) != 0) {
        free(data);
        fail("could not load VAD for language identification");
    }
    free(data);
    g_tinylid_set_threads(g_lid, g_threads);
}

static int detect_language(const float *samples, size_t sample_count, char *out, size_t out_size) {
    size_t offset = 0;
    if (sample_count == 0) return 0;
    ensure_lid();
    while (offset < sample_count) {
        size_t chunk = sample_count - offset;
        float probability = 0.0f;
        int status;
        if (chunk > DETECTION_WINDOW) chunk = DETECTION_WINDOW;
        out[0] = 0;
        status = g_tinylid_detect(g_lid, samples + offset, chunk, g_candidate_csv, out, out_size, &probability);
        if (g_debug) fprintf(stderr, "lid offset=%zu samples=%zu status=%d probability=%.6f out=%s\n", offset, chunk, status, (double)probability, status > 0 ? out : "-");
        if (status < 0) fail("language identification failed");
        if (status) {
            out[out_size - 1] = 0;
            return 1;
        }
        offset += chunk;
    }
    return 0;
}

static void transcribe_auto(const float *samples, size_t sample_count, Buffer *text_out, Buffer *language_out) {
    double pad_s = environment_double(L"TINYASR_PAD_S", 0.10);
    double lang_gap_s = environment_double(L"TINYASR_LANG_GAP_S", 0.3);
    double min_window_s = environment_double(L"TINYASR_MIN_WINDOW_S", 1.5);
    Region *regions = NULL;
    Window *windows = NULL;
    int region_count;
    int window_count;
    Buffer text;
    Buffer language;
    buffer_init(&text);
    buffer_init(&language);
    region_count = build_speech_regions(samples, sample_count, pad_s, &regions);
    window_count = build_windows(regions, (size_t)region_count, lang_gap_s, &windows);
    if (g_debug) {
        int di;
        fprintf(stderr, "auto samples=%zu pad=%.3f gap=%.3f min=%.3f regions=%d windows=%d\n", sample_count, pad_s, lang_gap_s, min_window_s, region_count, window_count);
        for (di = 0; di < window_count; di++) fprintf(stderr, "window %d start=%.3f end=%.3f duration=%.3f\n", di, (double)windows[di].start / SAMPLE_RATE, (double)windows[di].end / SAMPLE_RATE, (double)(windows[di].end - windows[di].start) / SAMPLE_RATE);
    }
    if (window_count <= 1) {
        char detected[64];
        char *code = NULL;
        if (g_candidate_count == 1) {
            code = xstrdup(g_candidates[0].language);
        } else if (detect_language(samples, sample_count, detected, sizeof(detected))) {
            code = xstrdup(detected);
        }
        if (code) {
            char *span_text = transcribe_span(samples, sample_count, code);
            if (span_text[0]) {
                buffer_append(&text, span_text, strlen(span_text));
                buffer_append(&language, code, strlen(code));
            }
            free(span_text);
            free(code);
        }
        if (text.len == 0) {
            buffer_clear(&language);
            buffer_append(&language, "auto", 4);
        }
    } else {
        char detected[64];
        char *fallback = NULL;
        char *previous = NULL;
        Span *spans = (Span *)xmalloc((size_t)window_count * sizeof(Span));
        int span_count = 0;
        int last_span_window = -2;
        int i;
        if (detect_language(samples, sample_count, detected, sizeof(detected))) fallback = xstrdup(detected);
        for (i = 0; i < window_count; i++) {
            Window window = windows[i];
            char *code = NULL;
            if (((double)(window.end - window.start) / (double)SAMPLE_RATE) < min_window_s) {
                if (previous) code = xstrdup(previous);
                else if (fallback) code = xstrdup(fallback);
            } else if (detect_language(samples + window.start, window.end - window.start, detected, sizeof(detected))) {
                code = xstrdup(detected);
            } else if (previous) {
                code = xstrdup(previous);
            } else if (fallback) {
                code = xstrdup(fallback);
            }
            if (!code) {
                if (g_candidate_count == 1) code = xstrdup(g_candidates[0].language);
                else if (detect_language(samples + window.start, window.end - window.start, detected, sizeof(detected)))
                    code = xstrdup(detected);
            }
            if (!code) {
                if (previous) { free(previous); previous = NULL; }
                last_span_window = -2;
                continue;
            }
            if (g_debug) fprintf(stderr, "window %d -> %s\n", i, code);
            if (previous) free(previous);
            previous = code;
            if (span_count > 0 && last_span_window == i - 1 && strcmp(spans[span_count - 1].language, code) == 0) {
                spans[span_count - 1].end = window.end;
            } else {
                spans[span_count].start = window.start;
                spans[span_count].end = window.end;
                spans[span_count].language = xstrdup(code);
                span_count++;
            }
            last_span_window = i;
        }
        if (previous) free(previous);
        {
            char **used = (char **)xmalloc((size_t)(span_count ? span_count : 1) * sizeof(char *));
            int used_count = 0;
            int j;
            for (j = 0; j < span_count; j++) {
                char *span_text = transcribe_span(samples + spans[j].start, spans[j].end - spans[j].start, spans[j].language);
                if (span_text[0]) {
                    int k;
                    int seen = 0;
                    if (text.len > 0) buffer_append_char(&text, '\n');
                    buffer_append(&text, span_text, strlen(span_text));
                    for (k = 0; k < used_count; k++) {
                        if (strcmp(used[k], spans[j].language) == 0) { seen = 1; break; }
                    }
                    if (!seen) used[used_count++] = xstrdup(spans[j].language);
                }
                free(span_text);
            }
            if (used_count == 0) {
                buffer_append(&language, "auto", 4);
            } else {
                for (j = 0; j < used_count; j++) {
                    if (j > 0) buffer_append_char(&language, '+');
                    buffer_append(&language, used[j], strlen(used[j]));
                    free(used[j]);
                }
            }
            free(used);
        }
        if (fallback) free(fallback);
        for (i = 0; i < span_count; i++) free(spans[i].language);
        free(spans);
    }
    free(regions);
    free(windows);
    *text_out = text;
    *language_out = language;
}

static void read_wave_stdin(float **samples_out, size_t *count_out) {
    unsigned char *wav;
    size_t wav_length;
    int format = 0;
    int channels = 0;
    int rate = 0;
    int bits = 0;
    long data_start = -1;
    long data_size = 0;
    size_t position;
    size_t count;
    size_t i;
    float *samples;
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
    samples = (float *)xmalloc(count * sizeof(float));
    for (i = 0; i < count; i++) {
        int16_t sample = (int16_t)read_u16(wav + data_start + i * 2);
        samples[i] = (float)sample / 32768.0f;
    }
    free(wav);
    *samples_out = samples;
    *count_out = count;
}

static void print_json_escaped(FILE *out, const char *text, size_t length) {
    size_t i;
    for (i = 0; i < length; i++) {
        unsigned char c = (unsigned char)text[i];
        switch (c) {
            case '"': fputs("\\\"", out); break;
            case '\\': fputs("\\\\", out); break;
            case '\b': fputs("\\b", out); break;
            case '\f': fputs("\\f", out); break;
            case '\n': fputs("\\n", out); break;
            case '\r': fputs("\\r", out); break;
            case '\t': fputs("\\t", out); break;
            default:
                if (c < 0x20) fprintf(out, "\\u%04x", (unsigned int)c);
                else fputc(c, out);
                break;
        }
    }
}

static void load_api(HMODULE module) {
    g_version = (version_fn)GetProcAddress(module, "tinyasr_version");
    g_load_file = (load_file_fn)GetProcAddress(module, "tinyasr_load_file");
    g_set_para_file = (set_para_file_fn)GetProcAddress(module, "tinyasr_set_para_file");
    g_set_threads = (set_threads_fn)GetProcAddress(module, "tinyasr_set_threads");
    g_asr_free = (asr_free_fn)GetProcAddress(module, "tinyasr_free");
    g_file_new = (file_new_fn)GetProcAddress(module, "tinyasr_file_new");
    g_file_push = (file_push_fn)GetProcAddress(module, "tinyasr_file_push");
    g_file_finish = (file_finish_fn)GetProcAddress(module, "tinyasr_file_finish");
    g_file_next = (file_next_fn)GetProcAddress(module, "tinyasr_file_next");
    g_file_free = (file_free_fn)GetProcAddress(module, "tinyasr_file_free");
    g_file_set_context = (file_set_context_fn)GetProcAddress(module, "tinyasr_file_set_context");
    g_tinylid_load = (tinylid_load_fn)GetProcAddress(module, "tinylid_load");
    g_tinylid_free = (tinylid_free_fn)GetProcAddress(module, "tinylid_free");
    g_tinylid_set_vad = (tinylid_set_vad_fn)GetProcAddress(module, "tinylid_set_vad");
    g_tinylid_set_threads = (tinylid_set_threads_fn)GetProcAddress(module, "tinylid_set_threads");
    g_tinylid_detect = (tinylid_detect_fn)GetProcAddress(module, "tinylid_detect");
    if (!g_version || !g_load_file || !g_set_para_file || !g_set_threads || !g_asr_free || !g_file_new ||
        !g_file_push || !g_file_finish || !g_file_next || !g_file_free || !g_file_set_context || !g_tinylid_load ||
        !g_tinylid_free || !g_tinylid_set_vad || !g_tinylid_set_threads || !g_tinylid_detect) {
        fail("tinyasr.dll does not export the expected C API");
    }
    if (g_version() != API_VERSION) {
        char message[96];
        sprintf(message, "unexpected tinyasr C API version %lu", (unsigned long)g_version());
        fail(message);
    }
}

int wmain(int argc, wchar_t **argv) {
    HMODULE module;
    wchar_t *wide_dll_path;
    char *threads_text;
    char *end = NULL;
    unsigned long parsed_threads;
    size_t csv_length = 1;
    int i;
    float *samples;
    size_t sample_count;
    Buffer text;
    Buffer language;
    char seconds[64];
    FILE *output;

    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    if (argc < 7) {
        fprintf(stderr, "usage: tinyasr-native-auto <vad.onnx> <tinylid.bin> <paragraph.tpar|-> <threads> <language> <model.tzf> [<language> <model.tzf> ...]\n");
        return 2;
    }
    g_vad_path = wide_to_utf8(argv[1]);
    g_tinylid_path = wide_to_utf8(argv[2]);
    g_paragraph_path = (wcscmp(argv[3], L"-") != 0) ? wide_to_utf8(argv[3]) : NULL;
    threads_text = wide_to_utf8(argv[4]);
    parsed_threads = strtoul(threads_text, &end, 10);
    if (end == threads_text || *end != 0 || parsed_threads == 0) fail("invalid thread count");
    g_threads = (unsigned int)parsed_threads;
    free(threads_text);
    if (((argc - 5) % 2) != 0) {
        fprintf(stderr, "tinyasr-native: every language must be followed by its model path\n");
        return 2;
    }
    for (i = 5; i + 1 < argc; i += 2) {
        if (g_candidate_count >= MAX_CANDIDATES) fail("too many languages");
        g_candidates[g_candidate_count].language = wide_to_utf8(argv[i]);
        g_candidates[g_candidate_count].model = wide_to_utf8(argv[i + 1]);
        g_candidate_count++;
    }
    if (g_candidate_count == 0) fail("at least one language and model are required");
    g_max_models = environment_positive_int(L"TINYASR_MAX_MODELS", 4);
    g_debug = environment_positive_int(L"TINYASR_DEBUG", 0);
    if (g_max_models > MAX_MODELS) fail("TINYASR_MAX_MODELS is too large");
    if (g_max_models > g_candidate_count) g_max_models = g_candidate_count;
    for (i = 0; i < g_candidate_count; i++) csv_length += strlen(g_candidates[i].language) + 1;
    g_candidate_csv = (char *)xmalloc(csv_length);
    g_candidate_csv[0] = 0;
    for (i = 0; i < g_candidate_count; i++) {
        if (i > 0) strcat(g_candidate_csv, ",");
        strcat(g_candidate_csv, g_candidates[i].language);
    }

    wide_dll_path = wide_environment(L"TINYASR_DLL");
    if (wide_dll_path && *wide_dll_path) module = LoadLibraryExW(wide_dll_path, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
    else module = LoadLibraryA("tinyasr.dll");
    if (!module) {
        char message[160];
        sprintf(message, "could not load tinyasr.dll (Windows error %lu)", (unsigned long)GetLastError());
        fail(message);
    }
    load_api(module);

    g_context_title = environment_utf8(L"TINYASR_CONTEXT_TITLE");
    g_context_description = environment_utf8(L"TINYASR_CONTEXT_DESCRIPTION");
    g_has_context = (g_context_title && g_context_title[0]) || (g_context_description && g_context_description[0]);
    if (g_debug) {
        fprintf(stderr, "tinyasr-native: context=%s beam=%d\n", g_has_context ? "on" : "off", g_has_context ? 4 : 1);
    }

    read_wave_stdin(&samples, &sample_count);
    transcribe_auto(samples, sample_count, &text, &language);
    format_seconds((double)sample_count / (double)SAMPLE_RATE, seconds);
    output = stdout;
    fputs("{\"text\":\"", output);
    print_json_escaped(output, text.data ? text.data : "", text.len);
    fputs("\",\"language\":\"", output);
    print_json_escaped(output, language.data ? language.data : "", language.len);
    fprintf(output, "\",\"audio_seconds\":%s}\n", seconds);
    fflush(output);

    for (i = 0; i < g_model_count; i++) {
        if (g_model_cache[i].handle) g_asr_free(g_model_cache[i].handle);
        free(g_model_cache[i].path);
    }
    if (g_lid) g_tinylid_free(g_lid);
    for (i = 0; i < g_candidate_count; i++) {
        free(g_candidates[i].language);
        free(g_candidates[i].model);
    }
    free(g_candidate_csv);
    free(samples);
    free(text.data);
    free(language.data);
    free(wide_dll_path);
    free((void *)g_vad_path);
    free((void *)g_tinylid_path);
    if (g_paragraph_path) free((void *)g_paragraph_path);
    free(g_context_title);
    free(g_context_description);
    FreeLibrary(module);
    return 0;
}
