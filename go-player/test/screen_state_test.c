/* Tests for the screen switch's state file (patch 0004, lkg-player/src/screen_state.h).
 * Built and run in the build container by `./go-player/build.sh --test`.
 * Nothing here touches DRM; the display part can only be tried on the Go. */
#include "screen_state.h"

#include <dirent.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>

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

static int parse(const char *text)
{
    return screen_state_parse(text, strlen(text));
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

static int entries(const char *dir)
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

static void test_parse(void)
{
    CHECK(parse("off") == 1);
    CHECK(parse("off\n") == 1);
    CHECK(parse("off\r\n") == 1);
    CHECK(parse("  off  \n") == 1);
    CHECK(parse("\n\t off") == 1);
    CHECK(parse("off on") == 1);
    CHECK(parse("off\tsince 23:30\n") == 1);
    CHECK(parse("on") == 0);
    CHECK(parse("on\n") == 0);
    CHECK(parse("") == 0);
    CHECK(parse("\n\n") == 0);
    CHECK(parse("OFF") == 0);
    CHECK(parse("Off") == 0);
    CHECK(parse("offx") == 0);
    CHECK(parse("offline") == 0);
    CHECK(parse("of") == 0);
    CHECK(parse("xoff") == 0);
    CHECK(parse("on off") == 0);
    CHECK(parse("\"off\"") == 0);
    CHECK(parse("0") == 0);
    CHECK(screen_state_parse("off\0junk", 8) == 1); /* a NUL ends the word */
    CHECK(screen_state_parse("\0off", 4) == 0);
    CHECK(screen_state_parse("offline", 3) == 1);   /* only the bytes given count */
    CHECK(screen_state_parse(NULL, 0) == 0);
}

static void test_join(void)
{
    char out[PATH_MAX];
    char small[12];
    char *long_dir = malloc(PATH_MAX + 2);
    CHECK(screen_state_join(out, sizeof(out), NULL, SCREEN_STATE_NAME) == -1);
    CHECK(screen_state_join(out, sizeof(out), "", SCREEN_STATE_NAME) == -1);
    CHECK(screen_state_join(out, sizeof(out), "run/user/1000", SCREEN_STATE_NAME) == -1);
    CHECK(screen_state_join(out, sizeof(out), "/run/user/1000", "") == -1);
    CHECK(screen_state_join(out, sizeof(out), "/run/user/1000", SCREEN_STATE_NAME) == 0 &&
          strcmp(out, "/run/user/1000/lkg-screen") == 0);
    CHECK(screen_state_join(out, sizeof(out), "/run/user/1000//", SCREEN_STATE_NAME) == 0 &&
          strcmp(out, "/run/user/1000/lkg-screen") == 0);
    CHECK(screen_state_join(out, sizeof(out), "/", SCREEN_STATE_NAME) == 0 &&
          strcmp(out, "/lkg-screen") == 0);
    CHECK(screen_state_join(small, sizeof(small), "/run/user/1000", SCREEN_STATE_NAME) == -1);
    if (long_dir) {
        memset(long_dir, 'a', PATH_MAX + 1);
        long_dir[0] = '/';
        long_dir[PATH_MAX + 1] = '\0';
        CHECK(screen_state_join(out, sizeof(out), long_dir, SCREEN_STATE_NAME) == -1);
        free(long_dir);
    }
}

static void on_alarm(int signal_number)
{
    static const char message[] = "FAIL: reading the state file blocked\n";
    ssize_t ignored;
    (void)signal_number;
    ignored = write(STDERR_FILENO, message, sizeof(message) - 1);
    (void)ignored;
    _exit(1);
}

static void test_read(const char *dir)
{
    char path[PATH_MAX];
    char text[80];
    CHECK(screen_state_join(path, sizeof(path), dir, SCREEN_STATE_NAME) == 0);

    CHECK(screen_state_read(path) == 0);                 /* no file */
    write_file(path, "", 0);
    CHECK(screen_state_read(path) == 0);                 /* empty */
    write_file(path, "off\n", 4);
    CHECK(screen_state_read(path) == 1);
    write_file(path, "off", 3);
    CHECK(screen_state_read(path) == 1);
    write_file(path, "on\n", 3);
    CHECK(screen_state_read(path) == 0);
    write_file(path, "maybe\n", 6);
    CHECK(screen_state_read(path) == 0);
    /* Only the first 64 bytes count: "off" ending at byte 64 counts, one later does not. */
    memset(text, ' ', sizeof(text));
    memcpy(text + SCREEN_STATE_READ_LIMIT - 3, "off", 3);
    write_file(path, text, SCREEN_STATE_READ_LIMIT);
    CHECK(screen_state_read(path) == 1);
    memset(text, ' ', sizeof(text));
    memcpy(text + SCREEN_STATE_READ_LIMIT - 2, "off", 3);
    write_file(path, text, SCREEN_STATE_READ_LIMIT + 1);
    CHECK(screen_state_read(path) == 0);
    if (geteuid() != 0) {                                /* root reads anything */
        write_file(path, "off\n", 4);
        CHECK(chmod(path, 0) == 0);
        CHECK(screen_state_read(path) == 0);             /* unreadable: on */
        CHECK(chmod(path, 0644) == 0);
    }
    CHECK(unlink(path) == 0);

    CHECK(mkdir(path, 0755) == 0);
    CHECK(screen_state_read(path) == 0);                 /* a folder: on */
    CHECK(rmdir(path) == 0);

    CHECK(mkfifo(path, 0644) == 0);
    signal(SIGALRM, on_alarm);
    alarm(3);
    CHECK(screen_state_read(path) == 0);                 /* a FIFO: on, and no wait */
    alarm(0);
    CHECK(unlink(path) == 0);
}

static void test_write(const char *dir)
{
    char path[PATH_MAX];
    char stale[PATH_MAX];
    char name[64];
    char text[16];
    char missing[PATH_MAX];
    struct stat status;
    CHECK(screen_state_join(path, sizeof(path), dir, SCREEN_STATE_NAME) == 0);

    /* No file yet. */
    CHECK(screen_state_write_on(dir) == 0);
    CHECK(read_text(path, text, sizeof(text)) == 3 && strcmp(text, "on\n") == 0);
    CHECK(screen_state_read(path) == 0);
    CHECK(entries(dir) == 1);

    /* Over "off": replaced whole, no temporary file left. */
    write_file(path, "off\n", 4);
    CHECK(screen_state_read(path) == 1);
    CHECK(screen_state_write_on(dir) == 0);
    CHECK(read_text(path, text, sizeof(text)) == 3 && strcmp(text, "on\n") == 0);
    CHECK(stat(path, &status) == 0 && S_ISREG(status.st_mode));
    CHECK(entries(dir) == 1);

    /* A stale temporary file with this pid's name is replaced and gone afterwards. */
    snprintf(name, sizeof(name), "." SCREEN_STATE_NAME ".%ld.tmp", (long)getpid());
    CHECK(screen_state_join(stale, sizeof(stale), dir, name) == 0);
    write_file(stale, "junk", 4);
    write_file(path, "off\n", 4);
    CHECK(screen_state_write_on(dir) == 0);
    CHECK(screen_state_read(path) == 0);
    CHECK(access(stale, F_OK) != 0);
    CHECK(entries(dir) == 1);

    /* A missing folder or no folder: fails, creates nothing. */
    CHECK(screen_state_join(missing, sizeof(missing), dir, "missing") == 0);
    errno = 0;
    CHECK(screen_state_write_on(missing) == -1 && errno == ENOENT);
    CHECK(screen_state_write_on(NULL) == -1);
    CHECK(screen_state_write_on("") == -1);
    CHECK(entries(dir) == 1);

    /* The target is a folder: the rename fails, the temporary file is removed. */
    CHECK(unlink(path) == 0);
    CHECK(mkdir(path, 0755) == 0);
    CHECK(screen_state_write_on(dir) == -1);
    CHECK(entries(dir) == 1);
    CHECK(rmdir(path) == 0);
}

static void test_next_action(void)
{
    int last = 0;
    /* Start, file on or missing: nothing. */
    CHECK(screen_next_action(0, &last, 0) == SCREEN_KEEP && last == 0);
    /* The Mac writes off: dark. */
    CHECK(screen_next_action(1, &last, 0) == SCREEN_GO_DARK && last == 1);
    CHECK(screen_next_action(1, &last, 1) == SCREEN_KEEP);
    /* The Mac writes on: light. */
    CHECK(screen_next_action(0, &last, 1) == SCREEN_WAKE && last == 0);
    /* Waking failed: tried again at the next read. */
    CHECK(screen_next_action(0, &last, 1) == SCREEN_WAKE);
    CHECK(screen_next_action(0, &last, 0) == SCREEN_KEEP);
    /* Going dark failed: not tried again until the file changes. */
    CHECK(screen_next_action(1, &last, 0) == SCREEN_GO_DARK);
    CHECK(screen_next_action(1, &last, 0) == SCREEN_KEEP);
    CHECK(screen_next_action(1, &last, 0) == SCREEN_KEEP);
    CHECK(screen_next_action(0, &last, 0) == SCREEN_KEEP && last == 0);
    CHECK(screen_next_action(1, &last, 0) == SCREEN_GO_DARK);
    /* A button woke it and "on" was written: the player sets last to 0. */
    last = 0;
    CHECK(screen_next_action(0, &last, 0) == SCREEN_KEEP);
    /* A button woke it but "on" could not be written: last stays 1, the file still
       says off, and the screen stays on until the file changes. */
    last = 1;
    CHECK(screen_next_action(1, &last, 0) == SCREEN_KEEP);
    /* Started with the file already off: dark at the first read. */
    last = 0;
    CHECK(screen_next_action(1, &last, 0) == SCREEN_GO_DARK);
}

static void test_hold_delay(void)
{
    /* Playing since 5 s, dark from 10 s to 25 s: the clock moves on 15 s. */
    CHECK(screen_hold_delay(10.0, 5.0, 25.0) == 15.0);
    /* A clip loaded at 18 s while dark: held only since then. */
    CHECK(screen_hold_delay(10.0, 18.0, 25.0) == 7.0);
    /* Never negative. */
    CHECK(screen_hold_delay(10.0, 30.0, 25.0) == 0.0);
    CHECK(screen_hold_delay(30.0, 5.0, 25.0) == 0.0);
}

int main(void)
{
    char dir[] = "/tmp/screen-state-test-XXXXXX";
    if (!mkdtemp(dir)) {
        perror("mkdtemp");
        return 2;
    }
    test_parse();
    test_join();
    test_read(dir);
    test_write(dir);
    test_next_action();
    test_hold_delay();
    rmdir(dir);
    printf("screen_state: %d checks, %d failed\n", checks, failures);
    return failures ? 1 : 0;
}
