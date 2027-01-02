(function (root) {
  function planChatter(text, options) {
    if (typeof text !== 'string' || !text.trim()) return [];
    options = options || {};
    var speed = Number.isFinite(options.speed) ? Math.max(3, Math.min(12, options.speed)) : 6;
    var variation = Number.isFinite(options.variation) ? Math.max(0, Math.min(1, options.variation)) : 0.25;
    var mood = ['neutral', 'happy', 'curious', 'sleepy', 'grumpy'].indexOf(options.mood) >= 0 ? options.mood : 'neutral';
    var seed = Number.isInteger(options.seed) ? Math.max(1, Math.min(9999, options.seed)) : 1;
    var state = seed * 104729;
    // Text also influences the voice, so two lines with the same length sound different.
    for (const ch of text) state = (state * 31 + ch.codePointAt(0)) % 2147483647;
    state ||= 1;
    function random() { state = (state * 48271) % 2147483647; return state / 2147483647; }

    var pieces = text.match(/[\p{L}\p{N}']+|[^\s]/gu) || [];
    var units = [];
    pieces.forEach(function (piece, index) {
      if (/^[\p{L}\p{N}']+$/u.test(piece)) {
        var groups = piece.toLowerCase().match(/[aeiouy]+|[^aeiouy]+/g) || [piece];
        var count = groups.filter(function (part) { return /[aeiouy]/.test(part); }).length;
        if (!count) count = 1;
        for (var i = 0; i < count; i++) units.push({ first: i === 0, last: i === count - 1, punctuation: '' });
      } else if (/[,.!?;:]/.test(piece) && units.length) units[units.length - 1].punctuation += piece;
    });
    if (!units.length) units.push({ first: true, last: true, punctuation: '' });
    if (units.length > 60) units = units.slice(0, 60);

    var start = 0, stop = -1;
    var events = [], at = 0, previousUnit = -1;
    units.forEach(function (part, index) {
      var unit = Math.floor(random() * 10);
      if (unit === previousUnit) unit = (unit + 1 + Math.floor(random() * 9)) % 10;
      previousUnit = unit;
      if (index > stop) {
        start = stop = index;
        while (stop + 1 < units.length && !units[stop].punctuation) stop++;
      }
      var question = units[stop].punctuation.includes('?');
      var phrase = stop === start ? 1 : (index - start) / (stop - start);
      var contour = question ? phrase * 2.2 : Math.sin(phrase * Math.PI) * 1.15 - phrase * 0.6;
      if (part.first) contour += 0.35;
      if (mood === 'happy') contour += 1.4;
      if (mood === 'curious') contour += 0.35 + phrase * 0.45;
      if (mood === 'sleepy') contour -= 1.6;
      if (mood === 'grumpy') contour -= 1.7 * phrase + .8;
      var accent = contour + (random() - 0.5) * variation * 5.5;
      var duration = Math.max(0.058, Math.min(0.32, ((mood === "sleepy" ? 1.3 : mood === "happy" ? .9 : 1) / speed) * (0.72 + random() * variation * 0.28)));
      var bend = (question && index === stop ? 1.15 : (part.last ? -0.45 : 0.12)) + (random() - 0.5) * variation * 2;
      var gain = Math.max(0.38, Math.min(0.82, 0.62 + (random() - 0.5) * variation * 0.18 + (mood === 'happy' ? 0.04 : 0)));
      // The scientist lands each remark dryly. The conductor accents the first
      // syllable and holds the last one for a precisely timed finish.
      var finish = index === stop;
      if (options.delivery === 'scientist') {
        accent = .47 * accent + .35;
        gain *= finish ? .91 : .97;
        duration *= finish ? .94 : 1.01;
        bend = finish ? (question ? .73 : -.38) : bend * .37;
      } else if (options.delivery === 'conductor') {
        accent = .88 * accent + (index === start ? 1.2 : .26) + .46 * Math.sin(phrase*Math.PI);
        gain *= index === start ? 1.08 : .98;
        duration *= finish ? 1.27 : (part.first ? 1.02 : .91);
        bend = finish ? (question ? 1.44 : -.83) : bend * .8;
      }
      duration = Math.min(.32,Math.max(.058,duration));
      events.push({ at: at, duration: duration, unit: unit, accent: accent, bend: bend, gain: gain });
      var pause = (part.last ? 0.034 : 0.009) + random() * variation * 0.012;
      if (part.punctuation === ',') pause += 0.1;
      else if (/[;:]/.test(part.punctuation)) pause += 0.16;
      else if (/[.!?]/.test(part.punctuation)) pause += 0.24;
      at += duration + pause;
    });
    var end = events[events.length - 1].at + events[events.length - 1].duration;
    if (end > 7) {
      var scale = 7 / end;
      events.forEach(function (event) { event.at *= scale; event.duration *= scale; });
    }
    return events;
  }
  root.planChatter = planChatter;
})(globalThis);
