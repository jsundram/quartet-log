// How this deck shows a person: the player calls Names.label for ctx.name(i),
// with the name style picked in the page or the config.
'use strict';

const Names = (() => {
    // People are shown by first name unless two of the ones on screen share it;
    // as initials, a clash takes a second letter of the first name (Je, Jo).
    // `shown` is everyone on screen together; without it, the top twelve.
    function label(D, i, shown, style) {
        const p = D.people[i]; if (!p) return null;
        const parts = p.name.trim().split(/\s+/), first = parts[0];
        const others = (shown ?? D.people.slice(0, 12).map((q, j) => j)).filter(j => j !== i).map(j => D.people[j]).filter(Boolean);
        switch (style) {
            case 'hidden': return null;
            case 'full': return p.name;
            case 'initials': {
                const mono = (q, n) => { const w = q.name.trim().split(/\s+/); return w[0].slice(0, n) + (w.length > 1 ? w[w.length - 1][0] : ''); };
                const one = mono(p, 1), clash = others.some(q => mono(q, 1).toUpperCase() === one.toUpperCase());
                return clash ? mono(p, 2) : one;
            }
            default: {
                const clash = others.some(q => q.name.split(/\s+/)[0] === first);
                return clash && parts.length > 1 ? `${first} ${parts[parts.length - 1][0]}.` : first;
            }
        }
    }
    return { label };
})();
