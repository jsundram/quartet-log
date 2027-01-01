# python3 musicxml_phrase.py <score.xml> <last bar> [end]: bars up to <last bar>, all four parts,
# as the notes of a quotes/ file: [part, start, length, Hz] in quarters, length 0 for a grace
# note; [end], in quarters, drops notes starting from there on. 2026's Haydn quote is
# `033_5m1.xml 2 3.5`: bars 1-2 without the upbeat into bar 3.
# The parts are taken in score order as vn1, vn2, va, vc. Check the result against the score
# note by note; ties and graces are the usual slips. kern_phrase.py does the same for kern.
import json, sys
import xml.etree.ElementTree as ET

STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
NAMES = ['vn1', 'vn2', 'va', 'vc']

def hz(pitch):
    midi = 12 * (int(pitch.findtext('octave')) + 1) + STEP[pitch.findtext('step')] + int(float(pitch.findtext('alter') or 0))
    return round(440 * 2 ** ((midi - 69) / 12), 2)

def bar_number(m):
    try: return int(m.get('number'))
    except (TypeError, ValueError): return None

def phrase(path, last_bar):
    root = ET.parse(path).getroot()
    notes = []
    for name, part in zip(NAMES, root.findall('part')):
        t, divisions, prev_start, ties = 0.0, 1, 0.0, {}
        for m in part.findall('measure'):
            n = bar_number(m)
            if n is not None and n > last_bar: break
            for el in m:
                if el.tag == 'attributes' and el.findtext('divisions'):
                    divisions = int(el.findtext('divisions'))
                elif el.tag in ('backup', 'forward'):
                    t += (-1 if el.tag == 'backup' else 1) * int(el.findtext('duration')) / divisions
                elif el.tag == 'note':
                    grace, chord = el.find('grace') is not None, el.find('chord') is not None
                    dur = 0 if grace else int(el.findtext('duration') or 0) / divisions
                    start = prev_start if chord else t
                    if el.find('rest') is None:
                        f = hz(el.find('pitch'))
                        tie = {x.get('type') for x in el.findall('tie')}
                        if 'stop' in tie and f in ties:
                            ties[f][2] = round(ties[f][2] + dur, 4)
                            if 'start' not in tie: del ties[f]
                        else:
                            note = [name, round(start, 4), round(dur, 4), f]
                            notes.append(note)
                            if 'start' in tie: ties[f] = note
                    if not chord and not grace:
                        prev_start, t = t, t + dur
                    elif not chord:
                        prev_start = t
    # Order matters: Sound's pizz() takes each note's jitter from its place in the list.
    # Part by part, then by time, the higher note of a chord first, as op33no5.js is.
    return sorted(notes, key=lambda n: (NAMES.index(n[0]), n[1], -n[3]))

if __name__ == '__main__':
    end = float(sys.argv[3]) if len(sys.argv) > 3 else float('inf')
    print(json.dumps([n for n in phrase(sys.argv[1], int(sys.argv[2])) if n[1] < end]))
