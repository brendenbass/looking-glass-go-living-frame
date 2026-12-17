"""Turns a no-prefix diff of base-0004/ against work-0005/ into a/ b/ paths (patch 0005)."""
import re
import sys

HEADER = "diff " + "--git "
out = []
for line in open(sys.argv[1]).read().split("\n"):
    if line.startswith(HEADER):
        line = re.sub(r"^(\S+ \S+) (?:base-0004|work-0005)/(\S+) work-0005/(\S+)$", r"\1 a/\2 b/\3", line)
    elif line.startswith("--- base-0004/"):
        line = "--- a/" + line[len("--- base-0004/"):]
    elif line.startswith("+++ work-0005/"):
        line = "+++ b/" + line[len("+++ work-0005/"):]
    out.append(line)
text = "\n".join(out)
assert "base-0004" not in text and "work-0005" not in text, "leftover"
open(sys.argv[2], "w").write(text)
