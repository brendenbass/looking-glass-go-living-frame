/* Tests for the play requests (patch 0006, lkg-player/src/play_request.h).
 * Built and run in the build container by `./go-player/build.sh --test`.
 * Nothing here touches DRM or GStreamer: the change of clip itself, the
 * decoders and the screen can only be tried on the Go. */
#include "play_request.h"

#include <dirent.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static int checks;
static int failures;

#define CHECK(condition) check((condition), #condition, __LINE__)

static void check(int ok, const char *text, int line)
{
    ++checks;
    if (!ok) {
        ++failures;
        fprintf(stderr, "FAIL line %d: %s\n", line, text);
    }
}

static void write_file(const char *path, const char *text, size_t length)
{
    FILE *file = fopen(path, "wb");
    if (!file) {
        perror(path);
        exit(2);
    }
    if (length && fwrite(text, 1, length, file) != length) {
        perror(path);
        exit(2);
    }
    fclose(file);
}

static int read_text(const char *path, char *buffer, size_t size)
{
    FILE *file = fopen(path, "rb");
    size_t count;
    if (!file)
        return -1;
    count = fread(buffer, 1, size - 1, file);
    buffer[count] = '\0';
    fclose(file);
    return (int)count;
}

static int entries_in(const char *dir)
{
    DIR *handle = opendir(dir);
    struct dirent *entry;
    int count = 0;
    if (!handle)
        return -1;
    while ((entry = readdir(handle)) != NULL)
        if (strcmp(entry->d_name, ".") != 0 && strcmp(entry->d_name, "..") != 0)
            ++count;
    closedir(handle);
    return count;
}

/* A playlist as the menu writes it: media paths with ".json" added, in name order. */
static char *show[] = {
    "/home/lkg/data/media/00-look.mp4.json",
    "/home/lkg/data/media/00a-mary today.mp4.json",
    "/home/lkg/data/media/01-arrive.mp4.json",
    "/home/lkg/data/media/02-temps.mp4.json",
    "/home/lkg/data/media/03-leave.mp4.json",
    "/home/lkg/data/media/04-village-arrive.mp4.json",
    "/home/lkg/data/media/05-village.mp4.json",
    "/home/lkg/data/media/06-village-leave.mp4.json",
    "/home/lkg/data/media/07-still.jpg.json",
};
#define SHOW_COUNT (sizeof(show) / sizeof(show[0]))
static PlayName show_names[SHOW_COUNT];

static int parse(const char *text, PlayRequest *request)
{
    return play_request_parse(text, strlen(text), show_names, SHOW_COUNT, request);
}

static void test_names(void)
{
    size_t n;
    const char *name;
    char *duplicates[] = {
        "/m/a/x.mp4.json", "/m/b/x.mp4.json", "/m/y.mp4.json", "/m/.json", "/m/sub/"
    };
    PlayName twice[5];
    play_names_fill(twice, duplicates, 5);
    CHECK(show_names[1].length == 18 && memcmp(show_names[1].name, "00a-mary today.mp4", 18) == 0);
    name = play_entry_name("/home/lkg/data/media/04-weather.mp4.json", &n);
    CHECK(n == 14 && memcmp(name, "04-weather.mp4", n) == 0);
    name = play_entry_name("04-weather.mp4", &n);
    CHECK(n == 14 && memcmp(name, "04-weather.mp4", n) == 0);
    name = play_entry_name("/m/.json", &n);
    CHECK(n == 5 && memcmp(name, ".json", n) == 0);
    name = play_entry_name("/m/sub/", &n);
    CHECK(n == 0);

    CHECK(play_find(show_names, SHOW_COUNT, "02-temps.mp4", 12) == 3);
    CHECK(play_find(show_names, SHOW_COUNT, "02-temps.mp4.json", 17) == 3);
    CHECK(play_find(show_names, SHOW_COUNT, "00a-mary today.mp4", 18) == 1);
    CHECK(play_find(show_names, SHOW_COUNT, "02-temps", 8) == PLAY_NO_INDEX);       /* no prefix */
    CHECK(play_find(show_names, SHOW_COUNT, "02-temps.mp", 11) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, "02-temps.mp4 ", 13) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, "02-TEMPS.mp4", 12) == PLAY_NO_INDEX);  /* exact case */
    CHECK(play_find(show_names, SHOW_COUNT, "media/02-temps.mp4", 18) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, "/home/lkg/data/media/02-temps.mp4", 33) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, "", 0) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, ".json", 5) == PLAY_NO_INDEX);
    CHECK(play_find(show_names, SHOW_COUNT, "02-temps.mp4.json.json", 22) == PLAY_NO_INDEX);
    /* The same name in two folders: the first in the list. */
    CHECK(play_find(twice, 5, "x.mp4", 5) == 0);
    CHECK(play_find(twice, 5, "y.mp4", 5) == 2);
    CHECK(play_find(twice, 5, ".json", 5) == 3);
    CHECK(play_find(twice, 5, "", 0) == PLAY_NO_INDEX);  /* "/m/sub/" has no name */
}

static void test_parse_words(void)
{
    PlayRequest r;
    CHECK(parse("pause", &r) == 0 && r.kind == PLAY_REQUEST_PAUSE);
    CHECK(parse("pause\n", &r) == 0 && r.kind == PLAY_REQUEST_PAUSE);
    CHECK(parse("pause\r\n", &r) == 0 && r.kind == PLAY_REQUEST_PAUSE);
    CHECK(parse("  pause \t\n", &r) == 0 && r.kind == PLAY_REQUEST_PAUSE);
    CHECK(parse("resume\n", &r) == 0 && r.kind == PLAY_REQUEST_RESUME);
    CHECK(parse("resume\nplay a b c\n", &r) == 0 && r.kind == PLAY_REQUEST_RESUME);
    CHECK(parse("all\n", &r) == 0 && r.kind == PLAY_REQUEST_ALL && r.first == PLAY_NO_INDEX);
    CHECK(parse("all", &r) == 0 && r.kind == PLAY_REQUEST_ALL);
    CHECK(parse("all \n", &r) == 0 && r.kind == PLAY_REQUEST_ALL);
    CHECK(parse("all 02-temps.mp4\n", &r) == 0 && r.kind == PLAY_REQUEST_ALL_FROM &&
          r.first == 3);
    CHECK(parse("all 02-temps.mp4.json\n", &r) == 0 && r.first == 3);
    CHECK(parse("all 02-temps.mp4  \n", &r) == 0 && r.first == 3);      /* blanks at the end */
    CHECK(parse("all  02-temps.mp4\n", &r) == 0 && r.first == 3);       /* two spaces */
    CHECK(parse("all\t02-temps.mp4\n", &r) == 0 && r.first == 3);
    CHECK(parse("all 00a-mary today.mp4\n", &r) == 0 && r.first == 1);  /* a space in it */

    /* Refused, with a reason. */
    CHECK(parse("", &r) == -1 && r.reason && strcmp(r.reason, "empty") == 0);
    CHECK(parse("\n", &r) == -1 && strcmp(r.reason, "empty") == 0);
    CHECK(parse("   \r\n", &r) == -1 && strcmp(r.reason, "empty") == 0);
    CHECK(parse("\nplay 01-arrive.mp4 02-temps.mp4 02-temps.mp4\n", &r) == -1);  /* first line */
    CHECK(parse("PAUSE\n", &r) == -1 && strcmp(r.reason, "unknown word") == 0);
    CHECK(parse("Pause\n", &r) == -1);
    CHECK(parse("paused\n", &r) == -1);
    CHECK(parse("stop\n", &r) == -1);
    CHECK(parse("next\n", &r) == -1);
    CHECK(parse("pause now\n", &r) == -1 && strcmp(r.reason, "words after pause or resume") == 0);
    CHECK(parse("resume 02-temps.mp4\n", &r) == -1);
    CHECK(parse("all 02-temps\n", &r) == -1 && strcmp(r.reason, "not a name in the playlist") == 0);
    CHECK(parse("all 99-none.mp4\n", &r) == -1 && r.first == PLAY_NO_INDEX);
    CHECK(parse("all 02-temps.mp4 03-leave.mp4\n", &r) == -1);
    CHECK(play_request_parse("pause\0junk", 10, show_names, SHOW_COUNT, &r) == -1 &&
          strcmp(r.reason, "a NUL byte in it") == 0);
    CHECK(play_request_parse("pause\n\0junk", 11, show_names, SHOW_COUNT, &r) == 0);  /* after the line */
    CHECK(play_request_parse("all 02-temps.mp4\0", 17, show_names, SHOW_COUNT, &r) == -1);
    /* Cut short by a writer that did not replace the file whole. */
    CHECK(parse("all 02-te", &r) == -1);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-te", &r) == -1);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4", &r) == -1);
    CHECK(parse("pau", &r) == -1);
}

static void test_parse_play(void)
{
    PlayRequest r;
    char *spaces[] = {
        "/m/a.mp4.json", "/m/a.mp4 b.mp4.json", "/m/b.mp4.json", "/m/c.mp4.json",
        "/m/b.mp4 c.mp4.json"
    };
    PlayName spaced[5];
    play_names_fill(spaced, spaces, 5);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-temps.mp4\n", &r) == 0 &&
          r.kind == PLAY_REQUEST_PLAY && r.first == 2 && r.from == 3 && r.to == 3);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-temps.mp4", &r) == 0 && r.first == 2);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-temps.mp4\r\n", &r) == 0 && r.to == 3);
    CHECK(parse("play 07-still.jpg 07-still.jpg 07-still.jpg\n", &r) == 0 &&
          r.first == 8 && r.from == 8 && r.to == 8);
    CHECK(parse("play 04-village-arrive.mp4.json 05-village.mp4 05-village.mp4.json\n", &r) == 0 &&
          r.first == 5 && r.from == 6 && r.to == 6);
    CHECK(parse("play 03-leave.mp4 01-arrive.mp4 03-leave.mp4\n", &r) == 0 &&
          r.first == 4 && r.from == 2 && r.to == 4);
    CHECK(parse("play 05-village.mp4 06-village-leave.mp4 01-arrive.mp4\n", &r) == 0 &&
          r.from == 7 && r.to == 2);                                   /* a range that wraps */
    /* Names with a space in them: split where all three are names. */
    CHECK(parse("play 00a-mary today.mp4 00a-mary today.mp4 00a-mary today.mp4\n", &r) == 0 &&
          r.first == 1 && r.from == 1 && r.to == 1);
    CHECK(parse("play 01-arrive.mp4 00a-mary today.mp4 02-temps.mp4\n", &r) == 0 &&
          r.first == 2 && r.from == 1 && r.to == 3);
    /* Blanks around the names are allowed when the exact text fits nothing. */
    CHECK(parse("play  01-arrive.mp4 02-temps.mp4 02-temps.mp4 \n", &r) == 0 && r.first == 2);
    CHECK(parse("play\t01-arrive.mp4 02-temps.mp4 02-temps.mp4\n", &r) == 0 && r.first == 2);

    /* Refused. */
    CHECK(parse("play\n", &r) == -1 && strcmp(r.reason, "not three names in the playlist") == 0);
    CHECK(parse("play 01-arrive.mp4\n", &r) == -1);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4\n", &r) == -1);
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-temps.mp4 02-temps.mp4\n", &r) == -1);
    CHECK(parse("play 01-arrive.mp4  02-temps.mp4 02-temps.mp4\n", &r) == -1);  /* two spaces inside */
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 99-none.mp4\n", &r) == -1 &&
          r.first == PLAY_NO_INDEX && r.from == PLAY_NO_INDEX && r.to == PLAY_NO_INDEX);
    CHECK(parse("play 01-arrive 02-temps 02-temps\n", &r) == -1);
    CHECK(parse("Play 01-arrive.mp4 02-temps.mp4 02-temps.mp4\n", &r) == -1 &&
          strcmp(r.reason, "unknown word") == 0);
    /* More than one way to read it: refused. */
    CHECK(play_request_parse("play a.mp4 b.mp4 c.mp4 c.mp4", 28, spaced, 5, &r) == -1 &&
          strcmp(r.reason, "the names can be read more than one way") == 0);
    CHECK(play_request_parse("play a.mp4 b.mp4 b.mp4 c.mp4", 28, spaced, 5, &r) == -1);
    /* One way only. */
    CHECK(play_request_parse("play a.mp4 b.mp4 c.mp4", 22, spaced, 5, &r) == 0 &&
          r.first == 0 && r.from == 2 && r.to == 3);
    CHECK(play_request_parse("play c.mp4 c.mp4 a.mp4 b.mp4", 28, spaced, 5, &r) == 0 &&
          r.first == 3 && r.from == 3 && r.to == 1);
}

static void test_parse_cost(void)
{
    /* The worst first line allowed, against 95 names built to match as many of
       its parts as possible ("a", "a a", "a a a", ...) while the whole never
       fits (it ends in "b"): every split is tried. It must stay quick, since
       the player looks four times a second. */
    static char storage[95][200];
    static char *list[95];
    static PlayName names[95];
    char text[PLAY_REQUEST_LIMIT];
    PlayRequest r;
    clock_t started;
    double seconds;
    double worst = 0;
    size_t i;
    size_t k;
    for (i = 0; i < 95; ++i) {
        size_t n = 0;
        n += (size_t)snprintf(storage[i], sizeof(storage[i]), "/m/a");
        for (k = 0; k < i; ++k)
            n += (size_t)snprintf(storage[i] + n, sizeof(storage[i]) - n, " a");
        snprintf(storage[i] + n, sizeof(storage[i]) - n, ".json");
        list[i] = storage[i];
    }
    play_names_fill(names, list, 95);
    CHECK(play_request_parse("play a a a a a a", 16, names, 95, &r) == -1 &&
          strcmp(r.reason, "the names can be read more than one way") == 0);
    CHECK(play_request_parse("play a a a a", 12, names, 95, &r) == -1);
    CHECK(play_request_parse("play a a a", 10, names, 95, &r) == 0 &&
          r.first == 0 && r.from == 0 && r.to == 0);
    /* "play a a a ... a  b" at several lengths: about three of the longest names
       is the worst (every split is in reach); longer lines are cut short by the
       longest name. */
    for (k = 100; k <= sizeof(text); k += 20) {
        size_t length = k < sizeof(text) ? k : sizeof(text);
        memcpy(text, "play ", 5);
        for (i = 5; i < length - 3; ++i)
            text[i] = i % 2 ? 'a' : ' ';
        memcpy(text + length - 3, " b\n", 3);
        started = clock();
        for (i = 0; i < 5; ++i)
            CHECK(play_request_parse(text, length, names, 95, &r) == -1);
        seconds = (double)(clock() - started) / CLOCKS_PER_SEC / 5.0;
        if (seconds > worst)
            worst = seconds;
    }
    memset(text + 5, ' ', sizeof(text) - 6);
    CHECK(play_request_parse(text, sizeof(text), names, 95, &r) == -1);
    printf("   (the worst request took %.5f s to read here)\n", worst);
    CHECK(worst < 0.01);
}

static void test_next_index(void)
{
    PlayHold free_round = {0, 0, 0};
    PlayHold one = {1, 5, 5};
    PlayHold three = {1, 3, 5};
    PlayHold wraps = {1, 8, 1};
    PlayHold broken = {1, 12, 3};
    /* Not held: the next in the list, round again after the last. */
    CHECK(play_next_index(&free_round, 0, 10) == 1);
    CHECK(play_next_index(&free_round, 9, 10) == 0);
    CHECK(play_next_index(&free_round, 0, 1) == 0);
    CHECK(play_next_index(&free_round, 0, 0) == 0);
    /* One clip held: itself again (the slideshow rewinds it, as a repeat). */
    CHECK(play_next_index(&one, 5, 10) == 5);
    /* A view's arriving clip before its held staying clip. */
    CHECK(play_next_index(&one, 4, 10) == 5);
    /* Any clip outside the range (after a button, for example): into the range. */
    CHECK(play_next_index(&one, 9, 10) == 5);
    /* A range of three. */
    CHECK(play_next_index(&three, 3, 10) == 4);
    CHECK(play_next_index(&three, 4, 10) == 5);
    CHECK(play_next_index(&three, 5, 10) == 3);
    CHECK(play_next_index(&three, 2, 10) == 3);
    CHECK(play_next_index(&three, 7, 10) == 3);
    /* A range past the end of the list: 8, 9, 0, 1, then 8. */
    CHECK(play_next_index(&wraps, 8, 10) == 9);
    CHECK(play_next_index(&wraps, 9, 10) == 0);
    CHECK(play_next_index(&wraps, 0, 10) == 1);
    CHECK(play_next_index(&wraps, 1, 10) == 8);
    CHECK(play_next_index(&wraps, 5, 10) == 8);
    CHECK(play_in_range(&wraps, 9) && play_in_range(&wraps, 0) && !play_in_range(&wraps, 2));
    /* A range outside the list (cannot come from a request): ignored. */
    CHECK(play_next_index(&broken, 3, 10) == 4);
}

static void test_apply(void)
{
    PlayRequest r;
    PlayHold hold = {0, 0, 0};
    PlayAction a;
    /* play: a jump to its first clip, held, playing. */
    CHECK(parse("play 01-arrive.mp4 02-temps.mp4 02-temps.mp4\n", &r) == 0);
    play_request_apply(&r, &hold, 6, 1, &a);
    CHECK(a.jump == 1 && a.target == 2 && a.pause == 0);
    CHECK(hold.held == 1 && hold.from == 3 && hold.to == 3);
    /* The same while that first clip plays: not loaded again, only held. */
    hold.held = 0;
    play_request_apply(&r, &hold, 2, 1, &a);
    CHECK(a.jump == 0 && a.target == 2 && a.pause == 0 && hold.held == 1);
    /* ...unless it failed to load: then it is loaded again. */
    play_request_apply(&r, &hold, 2, 0, &a);
    CHECK(a.jump == 1 && a.target == 2);
    /* all <first>: a jump, the round unlocked. */
    CHECK(parse("all 05-village.mp4\n", &r) == 0);
    play_request_apply(&r, &hold, 3, 1, &a);
    CHECK(a.jump == 1 && a.target == 6 && a.pause == 0 && hold.held == 0);
    hold.held = 1;
    play_request_apply(&r, &hold, 6, 1, &a);
    CHECK(a.jump == 0 && a.pause == 0 && hold.held == 0);
    /* all: unlocked, nothing else changes (not even the pause). */
    CHECK(parse("all\n", &r) == 0);
    hold.held = 1;
    play_request_apply(&r, &hold, 3, 1, &a);
    CHECK(a.jump == 0 && a.target == 3 && a.pause == -1 && hold.held == 0);
    play_request_apply(&r, &hold, 3, 1, &a);
    CHECK(a.jump == 0 && hold.held == 0);
    /* pause, resume: the hold stays as it is. */
    hold.held = 1;
    CHECK(parse("pause\n", &r) == 0);
    play_request_apply(&r, &hold, 3, 1, &a);
    CHECK(a.jump == 0 && a.pause == 1 && hold.held == 1);
    CHECK(parse("resume\n", &r) == 0);
    play_request_apply(&r, &hold, 3, 1, &a);
    CHECK(a.jump == 0 && a.pause == 0 && hold.held == 1);
}

/* The clock a clip runs by moves on by the time it was held. With pause and
   resume requests now possible while the screen is dark, check the sums
   against the slideshow's own rules (0004's screen_hold_delay). */
static void test_pause_clock(void)
{
    double started;
    double dark_started;
    double pause_started;
    double shift;
    /* Paused at 10 (lit), dark at 20, resumed at 30 while dark, lit at 40:
       held 10..40, so 30 s. */
    started = 0;
    pause_started = play_pause_start(0, 0, started, 10);
    dark_started = 20;
    shift = 30 - pause_started;               /* resume while dark */
    started += shift;
    dark_started = 30;
    started += screen_hold_delay(dark_started, started, 40);   /* lit, playing */
    CHECK(started == 30.0);
    /* Dark at 10, paused at 20 and resumed at 30 while dark, lit at 40: held 10..40. */
    started = 0;
    dark_started = 10;
    pause_started = play_pause_start(1, dark_started, started, 20);
    CHECK(pause_started == 10.0);
    started += 30 - pause_started;
    dark_started = 30;
    started += screen_hold_delay(dark_started, started, 40);
    CHECK(started == 30.0);
    /* Dark at 10, a clip loaded at 15 while dark, paused at 20, lit at 30 (still
       paused: no shift), resumed at 50: held 15..50. */
    started = 15;
    dark_started = 10;
    pause_started = play_pause_start(1, dark_started, started, 20);
    CHECK(pause_started == 15.0);
    started += 50 - pause_started;
    CHECK(started == 50.0);
    /* Dark at 10, a clip loaded at 15 while dark, paused at 20, resumed at 25
       while dark, lit at 40: held 15..40. */
    started = 15;
    dark_started = 10;
    pause_started = play_pause_start(1, dark_started, started, 20);
    started += 25 - pause_started;
    dark_started = 25;
    started += screen_hold_delay(dark_started, started, 40);
    CHECK(started == 40.0);
    /* Lit throughout: as the play/pause button counts. */
    CHECK(play_pause_start(0, 99, 5, 12) == 12.0);
}

static void on_alarm(int signal_number)
{
    static const char message[] = "FAIL: looking at the play request blocked\n";
    ssize_t ignored;
    (void)signal_number;
    ignored = write(STDERR_FILENO, message, sizeof(message) - 1);
    (void)ignored;
    _exit(1);
}

static void test_take(const char *dir)
{
    char path[PATH_MAX];
    char target[PATH_MAX];
    char missing[PATH_MAX];
    char text[PLAY_REQUEST_LIMIT];
    char *big;
    size_t length = 99;
    CHECK(screen_state_join(path, sizeof(path), dir, PLAY_REQUEST_NAME) == 0);
    CHECK(screen_state_join(target, sizeof(target), dir, "elsewhere") == 0);
    CHECK(screen_state_join(missing, sizeof(missing), dir, "missing") == 0);

    /* No file. */
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_NONE && length == 0);
    CHECK(play_file_take(missing, text, sizeof(text), &length) == PLAY_FILE_NONE);
    CHECK(play_file_take(NULL, text, sizeof(text), &length) == PLAY_FILE_NONE);
    CHECK(play_file_take("", text, sizeof(text), &length) == PLAY_FILE_NONE);

    /* A request: read, and gone afterwards, with nothing left behind. */
    write_file(path, "pause\n", 6);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ && length == 6 &&
          memcmp(text, "pause\n", 6) == 0);
    CHECK(access(path, F_OK) != 0 && entries_in(dir) == 0);
    write_file(path, "all", 3);                     /* no line end: read as it stands */
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ && length == 3);
    CHECK(entries_in(dir) == 0);
    write_file(path, "", 0);                         /* empty */
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ && length == 0);
    CHECK(entries_in(dir) == 0);

    /* Huge: only the first PLAY_REQUEST_LIMIT bytes are read. */
    big = malloc(1 << 20);
    if (big) {
        memset(big, 'x', 1 << 20);
        memcpy(big, "pause\n", 6);
        write_file(path, big, 1 << 20);
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ &&
              length == sizeof(text) && memcmp(text, "pause\n", 6) == 0);
        CHECK(entries_in(dir) == 0);
        memset(big, 'x', 1 << 20);
        write_file(path, big, 1 << 20);              /* no line end at all */
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_TOO_LONG &&
              length == 0);
        CHECK(entries_in(dir) == 0);
        write_file(path, big, PLAY_REQUEST_LIMIT);   /* exactly the limit, no line end */
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_TOO_LONG);
        write_file(path, big, PLAY_REQUEST_LIMIT - 1);
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ &&
              length == PLAY_REQUEST_LIMIT - 1);
        big[PLAY_REQUEST_LIMIT - 1] = '\n';           /* the line end as the last byte read */
        write_file(path, big, PLAY_REQUEST_LIMIT + 10);
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ);
        free(big);
        CHECK(entries_in(dir) == 0);
    }

    /* A link to a request: read through it (as 0004 reads lkg-screen); the link
       is removed, what it points to is not. */
    write_file(target, "resume\n", 7);
    CHECK(symlink(target, path) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ && length == 7 &&
          memcmp(text, "resume\n", 7) == 0);
    CHECK(access(target, F_OK) == 0 && entries_in(dir) == 1);
    CHECK(unlink(target) == 0);
    /* A link to nothing: removed. */
    CHECK(symlink(target, path) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_UNREADABLE);
    CHECK(entries_in(dir) == 0);

    /* Unreadable: removed. */
    if (geteuid() != 0) {                            /* root reads anything */
        write_file(path, "pause\n", 6);
        CHECK(chmod(path, 0) == 0);
        CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_UNREADABLE &&
              length == 0);
        CHECK(entries_in(dir) == 0);
    }

    /* A FIFO, and a link to one: never waited on, never read, removed. */
    signal(SIGALRM, on_alarm);
    alarm(3);
    CHECK(mkfifo(path, 0644) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_NOT_REGULAR);
    CHECK(entries_in(dir) == 0);
    CHECK(mkfifo(target, 0644) == 0 && symlink(target, path) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_NOT_REGULAR);
    CHECK(entries_in(dir) == 1 && unlink(target) == 0);
    alarm(0);

    /* A folder: left where it is, every time. */
    CHECK(mkdir(path, 0755) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_FOLDER);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_FOLDER);
    CHECK(entries_in(dir) == 1 && rmdir(path) == 0);
    /* A link to a folder: not read, the link removed. */
    CHECK(mkdir(target, 0755) == 0 && symlink(target, path) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_NOT_REGULAR);
    CHECK(entries_in(dir) == 1 && rmdir(target) == 0);

    /* A request written while one is being taken is kept for the next look: the
       file is renamed away before it is read. */
    write_file(path, "pause\n", 6);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ);
    write_file(path, "resume\n", 7);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ && length == 7);
    CHECK(entries_in(dir) == 0);
}

static void test_stale(const char *dir)
{
    char path[PATH_MAX];
    char target[PATH_MAX];
    CHECK(screen_state_join(path, sizeof(path), dir, PLAY_REQUEST_NAME) == 0);
    CHECK(screen_state_join(target, sizeof(target), dir, "elsewhere") == 0);
    CHECK(play_file_remove_stale(dir) == PLAY_STALE_NONE);
    CHECK(play_file_remove_stale(NULL) == PLAY_STALE_NONE);
    write_file(path, "play a b c\n", 11);
    CHECK(play_file_remove_stale(dir) == PLAY_STALE_REMOVED && access(path, F_OK) != 0);
    write_file(target, "pause\n", 6);
    CHECK(symlink(target, path) == 0);
    CHECK(play_file_remove_stale(dir) == PLAY_STALE_REMOVED && access(target, F_OK) == 0);
    CHECK(unlink(target) == 0);
    CHECK(mkfifo(path, 0644) == 0);
    CHECK(play_file_remove_stale(dir) == PLAY_STALE_REMOVED);
    CHECK(mkdir(path, 0755) == 0);
    CHECK(play_file_remove_stale(dir) == PLAY_STALE_FOLDER && rmdir(path) == 0);
    CHECK(entries_in(dir) == 0);
}

static void test_state(const char *dir)
{
    char path[PATH_MAX];
    char stale[PATH_MAX];
    char missing[PATH_MAX];
    char name[64];
    char text[PATH_MAX + 64];
    char small[16];
    struct stat status;
    CHECK(screen_state_join(path, sizeof(path), dir, PLAY_STATE_NAME) == 0);

    CHECK(play_state_format(text, sizeof(text), "04-weather.mp4", 14, 0, 0) == 27 &&
          strcmp(text, "04-weather.mp4 playing all\n") == 0);
    CHECK(play_state_format(text, sizeof(text), "04-weather.mp4", 14, 1, 1) == 27 &&
          strcmp(text, "04-weather.mp4 paused held\n") == 0);
    CHECK(play_state_format(text, sizeof(text), "00a-mary today.mp4", 18, 0, 1) > 0 &&
          strcmp(text, "00a-mary today.mp4 playing held\n") == 0);
    CHECK(play_state_format(text, sizeof(text), "04-weather.mp4.json", 14, 0, 0) == 27 &&
          strcmp(text, "04-weather.mp4 playing all\n") == 0);
    CHECK(play_state_format(small, sizeof(small), "04-weather.mp4", 14, 0, 0) == -1);

    /* Written whole, no temporary file left. */
    CHECK(play_state_write(dir, "04-weather.mp4", 14, 0, 0) == 0);
    CHECK(read_text(path, text, sizeof(text)) == 27 &&
          strcmp(text, "04-weather.mp4 playing all\n") == 0);
    CHECK(stat(path, &status) == 0 && S_ISREG(status.st_mode) && (status.st_mode & 0777) == 0644);
    CHECK(entries_in(dir) == 1);
    CHECK(play_state_write(dir, "05-village.mp4", 14, 1, 1) == 0);
    CHECK(read_text(path, text, sizeof(text)) > 0 &&
          strcmp(text, "05-village.mp4 paused held\n") == 0);
    CHECK(entries_in(dir) == 1);

    /* A stale temporary file with this pid's name is replaced and gone afterwards. */
    snprintf(name, sizeof(name), "." PLAY_STATE_NAME ".%ld.tmp", (long)getpid());
    CHECK(screen_state_join(stale, sizeof(stale), dir, name) == 0);
    write_file(stale, "junk", 4);
    CHECK(play_state_write(dir, "02-temps.mp4", 12, 0, 1) == 0);
    CHECK(read_text(path, text, sizeof(text)) > 0 &&
          strcmp(text, "02-temps.mp4 playing held\n") == 0);
    CHECK(access(stale, F_OK) != 0 && entries_in(dir) == 1);

    /* A missing folder or no folder: fails, creates nothing. */
    CHECK(screen_state_join(missing, sizeof(missing), dir, "missing") == 0);
    errno = 0;
    CHECK(play_state_write(missing, "02-temps.mp4", 12, 0, 0) == -1 && errno == ENOENT);
    CHECK(play_state_write(NULL, "02-temps.mp4", 12, 0, 0) == -1);
    CHECK(play_state_write("", "02-temps.mp4", 12, 0, 0) == -1);
    CHECK(entries_in(dir) == 1);

    /* The target is a folder: the rename fails, the temporary file is removed. */
    CHECK(unlink(path) == 0);
    CHECK(mkdir(path, 0755) == 0);
    CHECK(play_state_write(dir, "02-temps.mp4", 12, 0, 0) == -1);
    CHECK(entries_in(dir) == 1);
    CHECK(rmdir(path) == 0);
}

static void test_log_text(void)
{
    char out[16];
    char tiny[4];
    play_log_text("pause\n", 6, out, sizeof(out));
    CHECK(strcmp(out, "pause") == 0);
    play_log_text("pause\r\nmore", 11, out, sizeof(out));
    CHECK(strcmp(out, "pause") == 0);
    play_log_text("a\tb\x1b[2Jc", 8, out, sizeof(out));
    CHECK(strcmp(out, "a?b?[2Jc") == 0);
    play_log_text("play 01-arrive.mp4 02-temps.mp4", 31, out, sizeof(out));
    CHECK(strlen(out) == 15 && strcmp(out + 12, "...") == 0);
    play_log_text("play 01-arrive.", 15, out, sizeof(out));     /* fits exactly */
    CHECK(strcmp(out, "play 01-arrive.") == 0);
    play_log_text("", 0, out, sizeof(out));
    CHECK(out[0] == '\0');
    play_log_text("pause", 5, tiny, sizeof(tiny));
    CHECK(strcmp(tiny, "pau") == 0);
}

/* The way the player meets a request: written whole by a helper, taken, parsed. */
static void test_round_trip(const char *dir)
{
    char path[PATH_MAX];
    char temporary[PATH_MAX];
    char text[PLAY_REQUEST_LIMIT];
    size_t length = 0;
    PlayRequest r;
    CHECK(screen_state_join(path, sizeof(path), dir, PLAY_REQUEST_NAME) == 0);
    CHECK(screen_state_join(temporary, sizeof(temporary), dir, ".lkg-play.helper.tmp") == 0);
    static const char request[] = "play 04-village-arrive.mp4 05-village.mp4 05-village.mp4\n";
    write_file(temporary, request, sizeof(request) - 1);
    CHECK(rename(temporary, path) == 0);
    CHECK(play_file_take(dir, text, sizeof(text), &length) == PLAY_FILE_READ);
    CHECK(play_request_parse(text, length, show_names, SHOW_COUNT, &r) == 0 &&
          r.kind == PLAY_REQUEST_PLAY && r.first == 5 && r.from == 6 && r.to == 6);
    CHECK(entries_in(dir) == 0);
}

int main(void)
{
    char dir[] = "/tmp/play-request-test-XXXXXX";
    if (!mkdtemp(dir)) {
        perror("mkdtemp");
        return 2;
    }
    play_names_fill(show_names, show, SHOW_COUNT);
    test_names();
    test_parse_words();
    test_parse_play();
    test_parse_cost();
    test_next_index();
    test_apply();
    test_pause_clock();
    test_take(dir);
    test_stale(dir);
    test_state(dir);
    test_log_text();
    test_round_trip(dir);
    rmdir(dir);
    printf("play_request: %d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
