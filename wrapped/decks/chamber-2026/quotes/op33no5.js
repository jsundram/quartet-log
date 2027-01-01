// Haydn Op. 33 No. 5 opens, and ends, with this two-bar bow of a cadence,
// as written for all four parts (Vivace assai, 2/4, pp; quarter ≈ 132).
// Haydn's joke is opening with a goodbye, so it should sound like an aside.
'use strict';

Sound.quotes.op33no5 = {
    beat: 60 / 132,
    notes: [
        ['vn1', 0, 1.5, 293.66], ['vn1', 1.5, 0.25, 329.63], ['vn1', 1.75, 0.25, 369.99], ['vn1', 2, 1, 392.0],
        ['vn2', 0, 1, 369.99], ['vn2', 0, 1, 220.0], ['vn2', 2, 1, 392.0], ['vn2', 2, 1, 246.94],
        ['va', 0, 1, 261.63], ['va', 2, 1, 246.94],
        ['vc', 0, 1, 146.83], ['vc', 2, 1, 98.0],
    ],
};
