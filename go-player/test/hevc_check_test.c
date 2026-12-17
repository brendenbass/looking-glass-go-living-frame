/* Tests for the H.265 stream check of finished clips (patch 0005,
 * lkg-player/src/hevc_check.h). Built and run in the build container by
 * `./go-player/build.sh --test`. The vectors are hvcC boxes of real x265 encodes
 * (hevc_check_vectors.h); decoding on the Go can only be tried there. */
#include "hevc_check.h"
#include "hevc_check_vectors.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int checks;
static int failures;

#define CHECK(condition) check((condition), #condition, __LINE__)
#define PARSE(vector, info) hevc_parse_hvcc((vector), sizeof(vector), (info))

static void check(int ok, const char *text, int line)
{
    ++checks;
    if (!ok) {
        ++failures;
        fprintf(stderr, "FAIL line %d: %s\n", line, text);
    }
}

static int same(const char *a, const char *b)
{
    return a && b && strstr(a, b) != NULL;
}

/* The loop maker's own encode (hevcEncodeArgs), 2880x2560: accepted. */
static void test_go_wide(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_go_wide, &info) == 0);
    CHECK(info.parsed == 1);
    CHECK(info.profile_space == 0);
    CHECK(info.profile_idc == 1);
    CHECK((info.profile_compat & (1u << 30)) != 0); /* Main-compatible */
    CHECK(info.level_idc == 153);                   /* 5.1 */
    CHECK(info.chroma_format_idc == 1);
    CHECK(info.bit_depth_luma == 8 && info.bit_depth_chroma == 8);
    CHECK(info.width == 2880 && info.height == 2560);
    CHECK(info.cropped == 0);
    CHECK(info.max_sub_layers == 1);
    CHECK(info.max_dec_pic_buffering == 3);         /* x265 ref=1 signals 2 + 1 */
    CHECK(info.max_num_reorder_pics == 0);
    CHECK(hevc_finished_refusal(&info, 2880, 2560) == NULL);
    /* the sample entry's size must be the coded size */
    CHECK(same(hevc_finished_refusal(&info, 1440, 2560), "display size"));
    CHECK(same(hevc_finished_refusal(&info, 2880, 2558), "display size"));
}

static void test_main(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_main, &info) == 0);
    CHECK(info.profile_idc == 1 && info.level_idc == 30);
    CHECK(info.width == 64 && info.height == 64);
    CHECK(info.max_dec_pic_buffering == 3 && info.max_num_reorder_pics == 0);
    CHECK(hevc_finished_refusal(&info, 64, 64) == NULL);
}

/* x265 bframes=3: reorders frames, refused. */
static void test_bframes(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_bframes, &info) == 0);
    CHECK(info.profile_idc == 1 && info.chroma_format_idc == 1 && info.bit_depth_luma == 8);
    CHECK(info.max_dec_pic_buffering == 5);
    CHECK(info.max_num_reorder_pics == 2);
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "reorders frames"));
}

/* Main 10: refused (as not Main profile; its 10-bit depth is read too). */
static void test_main10(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_main10, &info) == 0);
    CHECK(info.profile_idc == 2);
    CHECK(info.bit_depth_luma == 10 && info.bit_depth_chroma == 10);
    CHECK(info.width == 64 && info.max_num_reorder_pics == 0);
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "not Main profile"));
    /* the depth check on its own */
    info.profile_idc = 1;
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "not 8-bit"));
}

/* 4:4:4 (range extensions): refused; chroma_format_idc 3 has one more bit. */
static void test_444(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_444, &info) == 0);
    CHECK(info.profile_idc == 4);
    CHECK(info.chroma_format_idc == 3);
    CHECK(info.width == 64 && info.height == 64);
    CHECK(info.bit_depth_luma == 8 && info.max_num_reorder_pics == 0);
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "not Main profile"));
    info.profile_idc = 1;
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "not 4:2:0"));
}

/* 100x100 is coded as 104x104 with a conformance window: refused. */
static void test_crop(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_crop, &info) == 0);
    CHECK(info.width == 104 && info.height == 104);
    CHECK(info.cropped == 1);
    CHECK(info.bit_depth_luma == 8 && info.max_num_reorder_pics == 0);
    CHECK(same(hevc_finished_refusal(&info, 100, 100), "display size"));
    CHECK(same(hevc_finished_refusal(&info, 104, 104), "display size"));
}

/* Three temporal sub-layers: the profile_tier_level's sub-layer part is skipped
   correctly (the fields after it come out right). */
static void test_layers(void)
{
    HevcStreamInfo info;
    CHECK(PARSE(hvcc_layers, &info) == 0);
    CHECK(info.max_sub_layers == 3);
    CHECK(info.width == 64 && info.height == 64);
    CHECK(info.chroma_format_idc == 1 && info.bit_depth_luma == 8);
    CHECK(info.max_dec_pic_buffering == 5 && info.max_num_reorder_pics == 2);
    CHECK(same(hevc_finished_refusal(&info, 64, 64), "reorders frames"));
}

/* Every shortened box is refused without reading past its end, and nothing is
   left marked parsed. */
static void truncations(const uint8_t *vector, size_t size)
{
    size_t n;
    int bad = 0;
    for (n = 0; n < size; ++n) {
        HevcStreamInfo info;
        uint8_t *copy = malloc(n ? n : 1);
        if (!copy)
            exit(2);
        memcpy(copy, vector, n);
        if (hevc_parse_hvcc(copy, n, &info) != -1 || info.parsed != 0 ||
            hevc_finished_refusal(&info, 64, 64) == NULL)
            ++bad;
        free(copy);
    }
    CHECK(bad == 0);
}

static void test_truncated(void)
{
    truncations(hvcc_go_wide, sizeof(hvcc_go_wide));
    truncations(hvcc_main, sizeof(hvcc_main));
    truncations(hvcc_444, sizeof(hvcc_444));
    truncations(hvcc_crop, sizeof(hvcc_crop));
    truncations(hvcc_layers, sizeof(hvcc_layers));
}

/* Garbage and bit flips never crash or read out of bounds (worth running once
   with -fsanitize=address,undefined) and never yield an accepted stream from a
   box without an SPS. */
static void test_garbage(void)
{
    uint32_t seed = 12345;
    uint8_t buffer[sizeof(hvcc_main)];
    int i, crashes_avoided = 0, accepted_without_sps = 0;
    for (i = 0; i < 20000; ++i) {
        HevcStreamInfo info;
        size_t k;
        memcpy(buffer, hvcc_main, sizeof(buffer));
        for (k = 0; k < 1 + (size_t)(i % 6); ++k) {
            seed = seed * 1103515245u + 12345u;
            buffer[(seed >> 8) % sizeof(buffer)] ^= (uint8_t)(1u << ((seed >> 4) % 8));
        }
        if (hevc_parse_hvcc(buffer, sizeof(buffer), &info) == 0 && !info.parsed)
            ++accepted_without_sps;
        ++crashes_avoided;
    }
    for (i = 0; i < 20000; ++i) {
        HevcStreamInfo info;
        size_t k;
        for (k = 0; k < sizeof(buffer); ++k) {
            seed = seed * 1103515245u + 12345u;
            buffer[k] = (uint8_t)(seed >> 16);
        }
        buffer[0] = 1;
        (void)hevc_parse_hvcc(buffer, sizeof(buffer), &info);
        ++crashes_avoided;
    }
    CHECK(crashes_avoided == 40000);
    CHECK(accepted_without_sps == 0);
    {
        HevcStreamInfo info;
        uint8_t wrong_version[sizeof(hvcc_main)];
        memcpy(wrong_version, hvcc_main, sizeof(wrong_version));
        wrong_version[0] = 0;
        CHECK(hevc_parse_hvcc(wrong_version, sizeof(wrong_version), &info) == -1);
        CHECK(hevc_parse_hvcc(NULL, 0, &info) == -1);
    }
}

/* Emulation prevention bytes: 00 00 03 -> 00 00. */
static void test_unescape(void)
{
    static const uint8_t a[] = {0x00, 0x00, 0x03, 0x01};
    static const uint8_t b[] = {0x00, 0x00, 0x03, 0x03, 0x00, 0x00, 0x03, 0x00};
    static const uint8_t c[] = {0x00, 0x03, 0x00, 0x00, 0x03};
    uint8_t out[16];
    size_t n;
    n = hevc_unescape(a, sizeof(a), out, sizeof(out));
    CHECK(n == 3 && out[0] == 0 && out[1] == 0 && out[2] == 1);
    n = hevc_unescape(b, sizeof(b), out, sizeof(out));
    CHECK(n == 6 && out[2] == 3 && out[3] == 0 && out[4] == 0 && out[5] == 0);
    n = hevc_unescape(c, sizeof(c), out, sizeof(out));
    CHECK(n == 4 && out[1] == 3 && out[3] == 0);
    n = hevc_unescape(b, sizeof(b), out, 2); /* never past the output's end */
    CHECK(n == 2);
}

/* ue(v): 1 -> 0, 010 -> 1, 011 -> 2, 00100 -> 3, 000010000 -> 15; and overruns. */
static void test_ue(void)
{
    static const uint8_t bits[] = {0xa6, 0x40, 0x80}; /* 1 010 011 00100 000010000 000 */
    static const uint8_t zeros[] = {0x00, 0x00, 0x00, 0x00, 0x00};
    HevcBits b = {bits, sizeof(bits), 0, 0};
    CHECK(hevc_bits_ue(&b) == 0);
    CHECK(hevc_bits_ue(&b) == 1);
    CHECK(hevc_bits_ue(&b) == 2);
    CHECK(hevc_bits_ue(&b) == 3);
    CHECK(hevc_bits_ue(&b) == 15);
    CHECK(b.overrun == 0);
    hevc_bits_ue(&b);
    CHECK(b.overrun == 1);
    {
        HevcBits z = {zeros, sizeof(zeros), 0, 0};
        hevc_bits_ue(&z);
        CHECK(z.overrun == 1);
    }
}

int main(void)
{
    test_go_wide();
    test_main();
    test_bframes();
    test_main10();
    test_444();
    test_crop();
    test_layers();
    test_truncated();
    test_garbage();
    test_unescape();
    test_ue();
    printf("hevc_check: %d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
