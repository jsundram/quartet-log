// This deck's choices: which slides, in what order and for how long, and what
// they say. The slides read it when they're defined; node reads it with import().
// A classic script rather than a module, because the deck opens from file://,
// where Chrome won't load modules.
'use strict';

globalThis.WRAPPED_CONFIG = {
    title: 'My year in chamber music',
    brand: 'Chamber Music Wrapped',
    year: 2026,
    // Posted: private/data.js is the input the posted files were made from, so
    // `data` won't rebuild it from the sheet, which keeps changing.
    frozen: true,
    // The sheet's timestamps are read in this zone, which decides days and hours.
    timeZone: 'America/New_York',

    // Story order. Pieces per day and Biggest day are defined in slides.js but
    // left out, and Top composers plays as the second half of Composers.
    order: ['title', 'pieces', 'days', 'gaps', 'summer', 'clock', 'composers', 'works', 'seat', 'viola', 'house',
        'network', 'new-people', 'long-tail', 'cycles', 'haydn', 'haydn-circle', 'boccherini', 'boccherini-circle', 'outro'],

    // Seconds, where a slide plays shorter than it was written. The opening run
    // of counts plays faster, so the music arrives sooner, and a few later slides
    // are trimmed so the deck fits a Reel. The Haydn and Boccherini slides aren't
    // paced: their quotes would be rushed.
    pace: { pieces: 7.5, days: 8, gaps: 7.5, summer: 8, clock: 7, network: 10.5, 'haydn-circle': 10, 'boccherini-circle': 10, 'long-tail': 9 },
    reelLimit: 180,

    background: 'bright',
    names: 'initials',

    copy: {
        'haydn-circle': { coda: 'Danke.' },
        'boccherini-circle': { kicker: 'SPREADING THE LOVE OF BOCCHERINI', coda: 'Grazie.' },
    },
    // Workshop repertoire and a piece prepared for a performance top the play
    // counts without being what "most played" means here: coming back to it by
    // choice. A composer, or a composer and title.
    exclude: { mostPlayed: ['Grieg', 'Dvorak', 'Bruch', 'Tchaikovsky', 'Faure', 'Brahms', 'Haydn 50#6'] },
    // Footnotes for composer tabs that are a selection rather than every quartet.
    notes: { cycles: { Dvorak: 'Dvořák: Nos. 8–14, the standard set · quartetroulette.com/dvorak' } },
    // Each names a file in quotes/.
    quotes: { haydn: 'op33no5', boccherini: 'op48no5' },

    // Heights at 1080 wide.
    formats: { reel: 1920, stories: 1920, post: 1440 },
    // Seconds a slide's own story and post files hold their last frame, so these
    // look-alike covers show different lengths in Instagram's picker.
    hold: { gaps: 1.2, viola: 1.7, 'haydn-circle': 0.7 },

    // Posted before the checks existed. These slides open on their background
    // alone, so frame 0 is blank, and blank frames on one background look alike;
    // the two circles open identically. Waived only so the posted deck can be
    // regenerated: a new deck's slides should say what they are at t = 0.
    checks: {
        waive: {
            frame0: ['pieces', 'gaps', 'summer', 'clock', 'composers', 'seat', 'viola', 'house', 'new-people', 'long-tail', 'cycles'],
            lookalike: ['pieces', 'gaps', 'summer', 'clock', 'seat', 'viola', 'house', 'new-people', 'long-tail', 'haydn-circle', 'boccherini-circle'],
        },
    },
};
