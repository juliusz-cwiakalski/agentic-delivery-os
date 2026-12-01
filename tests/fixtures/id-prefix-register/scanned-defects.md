# Scanned snippet: one planted defect per line, as "<token> | <expected clue>".

# The table-driven grammar case reads this fixture as its input and requires

# exactly one grammar finding per line whose message carries the expected clue.

Z-01 | shorter than
PH-01-s02 | lowercase
PH-01-S-02 | shorter than
PH-01_S02 | neither a number nor a word
PH-001 | width 3
DC-10 | width 2
DEC-0055 | width 4
P1-01 | must be letters
