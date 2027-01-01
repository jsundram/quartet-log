# python3 kern_phrase.py <score.krn> <last bar> [end]: bars 0 to <last bar>, all four parts, as the
# notes of a quotes/ file: [part, start, length, Hz] in quarters, length 0 for a grace note;
# [end], in quarters, drops notes starting from there on. 2026's Boccherini quote is
# `Op48-5.krn 4 12`: the pickup and bars 1-4, without the pickup into bar 5.
# Check the result against the score note by note; ties and graces are the usual slips.
import re, sys, json
path = sys.argv[1]; last_bar = int(sys.argv[2])
lines = open(path).read().split('\n')
start = next(i for i, l in enumerate(lines) if l.startswith('**kern')) + 1
cols = {0: 'vc', 2: 'va', 4: 'vn2', 6: 'vn1'}
t = {c: 0.0 for c in cols}; notes = []; open_tie = {}; graces = {c: [] for c in cols}
def hz(p):
    m = re.match(r'([a-gA-G]+)([#\-n]*)', p); letters, acc = m.group(1), m.group(2)
    step = 'CDEFGAB'.index(letters[0].upper()); semis = [0, 2, 4, 5, 7, 9, 11][step]
    octave = 3 + len(letters) if letters[0].islower() else 4 - len(letters)
    semis += acc.count('#') - acc.count('-')
    return round(440 * 2 ** ((12 * (octave + 1) + semis - 69) / 12), 2)
for l in lines[start:]:
    if l.startswith('=') :
        bar = re.match(r'=(\d+)', l)  # repeats and the final double bar have no number
        if bar and int(bar.group(1)) > last_bar: break
        continue
    # Columns are fixed at the score's opening layout; a split or merge moves them.
    if l.startswith('*') and any(tok in ('*^', '*v', '*+', '*-', '*x') for tok in l.split('\t')):
        sys.exit(f'kern_phrase: the spines split or merge before bar {last_bar + 1}; this reads only the opening layout')
    if l.startswith('*') or l.startswith('!'): continue
    f = l.split('\t')
    for c, part in cols.items():
        tok = f[c]
        if tok == '.': continue
        m = re.match(r'[\[\(]*(\d+)(\.*)', tok)
        dur = 4 / int(m.group(1)) * (2 - 0.5 ** len(m.group(2)))
        if 'q' in tok:
            pm = re.search(r'([a-gA-G]+[#\-n]*)', tok.split(m.group(0), 1)[1]); graces[c].append(hz(pm.group(1))); continue
        if 'r' in tok: t[c] += dur; continue
        pm = re.search(r'([a-gA-G]+[#\-n]*)', tok[m.end():]); f0 = hz(pm.group(1))
        for g in graces[c]: notes.append([part, round(t[c], 4), 0, g])
        graces[c] = []
        if ']' in tok or '_' in tok:
            k = open_tie.pop(c); k[2] = round(k[2] + dur, 4)
            if '_' in tok: open_tie[c] = k
        else:
            n = [part, round(t[c], 4), round(dur, 4), f0]; notes.append(n)
            if '[' in tok: open_tie[c] = n
        t[c] += dur
end = float(sys.argv[3]) if len(sys.argv) > 3 else float('inf')
print(json.dumps([n for n in notes if n[1] < end]))
print('ends', t, file=sys.stderr)
