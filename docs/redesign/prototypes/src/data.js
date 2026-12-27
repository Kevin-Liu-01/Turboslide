// The sample decks. Every slide is data: a ground and a list of elements on a 1600 by 900 sheet.
let _id = 0;
const T = (x, y, w, text, size, o = {}) => ({ id: 'e' + ++_id, t: 'text', x, y, w, h: 0, text, size, wt: 500, al: 'left', lh: 1.12, ...o });
const R = (x, y, w, h, color, o = {}) => ({ id: 'e' + ++_id, t: 'rect', x, y, w, h, color, ...o });
const P = (x, y, w, h, src, o = {}) => ({ id: 'e' + ++_id, t: 'img', x, y, w, h, src, ...o });
const S_ = (d, els, o = {}) => ({ id: 's' + ++_id, bg: d.bg, fg: d.fg, els, notes: '', ...o });

const cover = (d, title, sub, pic, dark) =>
  S_(d, [P(0, 0, 1600, 610, pic), T(88, 648, 1050, title, d.big || 100, { wt: d.wt, lh: 0.98 }), T(1180, 806, 330, sub, 30, { wt: 400, al: 'right' })]);
const list = (d, title, items) =>
  S_(d, [T(96, 84, 1200, title, 64, { wt: d.wt }), ...items.flatMap(([a, b], i) => [T(96, 292 + i * 128, 620, a, 44, { wt: d.wt }), T(760, 298 + i * 128, 740, b, 32, { wt: 400, lh: 1.3 })])]);
const big = (d, num, text, o) => S_(d, [T(84, 150, 1450, num, 340, { wt: d.wt, lh: 0.95 }), T(100, 600, 960, text, 46, { wt: 400, lh: 1.25 })], o);
const bars = (d, title, v) => {
  const m = Math.max(...v.map((x) => x[1])), w = 1408 / v.length;
  return S_(d, [T(96, 84, 1300, title, 64, { wt: d.wt }), ...v.flatMap(([n, k], i) => {
    const h = Math.round((k / m) * 440);
    return [R(96 + i * w, 764 - h, w - 24, h, i === v.length - 1 ? d.ac : d.fg), T(96 + i * w, 786, w - 24, n, 28, { wt: 400 }), T(96 + i * w, 764 - h - 48, w - 24, String(k), 32, { wt: d.wt })];
  })]);
};
const quote = (d, text, by, o) => S_(d, [T(96, 200, 1380, text, 92, { wt: d.wt, lh: 1.08 }), T(100, 770, 900, by, 32, { wt: 400 })], o);
const split = (d, title, text, pic) => S_(d, [P(800, 0, 800, 900, pic), T(96, 96, 620, title, 76, { wt: d.wt, lh: 1.04 }), T(100, 470, 560, text, 34, { wt: 400, lh: 1.38 })]);

const D1 = { bg: '#ffffff', fg: '#0b0b0c', ac: '#e0342b', wt: 600 };
const D2 = { bg: '#17308f', fg: '#f6f1e4', ac: '#f0b429', wt: 500, big: 104 };
const D3 = { bg: '#ff5a1f', fg: '#1a0b04', ac: '#ffffff', wt: 700, big: 108 };
const D4 = { bg: '#06382b', fg: '#9df2c6', ac: '#ffffff', wt: 500 };
const D5 = { bg: '#ffc91f', fg: '#16130a', ac: '#e0342b', wt: 700, big: 112 };
const D6 = { bg: '#0a0a0f', fg: '#ffffff', ac: '#6ea8ff', wt: 500, big: 132 };
const D7 = { bg: '#ffb3c7', fg: '#3b0b1b', ac: '#e0342b', wt: 600 };

const DECKS = [
  { id: 'northwind', name: 'Northwind quarterly review', when: 'Today', hue: 27, chroma: 0.19, font: 'Inter', d: D1, people: 3, slides: [
    S_(D1, [P(872, 90, 728, 720, 'earthw'), T(96, 330, 860, 'Northwind quarterly review', 104, { wt: 600, lh: 1.02 }), T(100, 690, 640, 'Where the quarter stands and what ships next', 32, { wt: 400, lh: 1.35 }), R(96, 250, 88, 14, '#e0342b')]),
    list(D1, 'Agenda', [['Revenue', 'Up 18 percent on the quarter, led by renewals'], ['Regions', 'Lisbon opened in October and is ahead of plan'], ['Product', 'The importer ships on 12 January'], ['Decision', 'Two hires or one new market']]),
    bars(D1, 'Revenue in millions', [['Q1', 41], ['Q2', 44], ['Q3', 52], ['Q4', 61]]),
    big(D1, '94%', 'of customers renewed this quarter. The four that left named price.'),
    S_({ bg: '#e0342b', fg: '#ffffff' }, [T(96, 260, 1300, 'We open Osaka in the spring', 136, { wt: 600, lh: 1.02 }), T(100, 770, 900, 'Decision needed by 15 January', 34, { wt: 400 })]),
  ] },
  { id: 'kanagawa', name: 'Prints of the floating world', when: 'Yesterday', hue: 268, chroma: 0.16, font: 'Garamond', d: D2, people: 1, slides: [
    cover(D2, 'Prints of the floating world', 'Lecture four', 'wave'),
    quote(D2, '“If heaven gives me ten more years, I shall become a true artist.”', 'Hokusai, aged 88'),
    list(D2, 'Three prints to compare', [['The Great Wave', 'Three boats, one mountain, a wave made of claws'], ['South Wind, Clear Sky', 'The mountain alone, in red'], ['Rainstorm', 'The same slope, with lightning at its foot']]),
    split(D2, 'Prussian blue arrives', 'The pigment reached Osaka around 1820. It held its colour in light, and printers could lay it in long gradients.', 'wave'),
  ] },
  { id: 'harbour', name: 'Harbour lights 2027', when: 'Monday', hue: 40, chroma: 0.2, font: 'Bricolage', d: D3, people: 4, slides: [
    cover(D3, 'Harbour lights 2027', 'Funding proposal for the pier', 'light'),
    big(D3, '1794', 'The lamp was first lit in 1794. It has been dark since the storm in March.'),
    bars(D3, 'What the repair costs, in thousands', [['Lens', 84], ['Stair', 120], ['Wiring', 62], ['Paint', 31], ['Opening', 18]]),
    quote(D3, 'You can see it from every boat that comes home.', 'Harbour master'),
  ] },
  { id: 'cables', name: 'Subsea route proposal', when: '12 December', hue: 168, chroma: 0.09, font: 'Geist', d: D4, people: 2, slides: [
    cover(D4, 'Subsea route proposal', 'Lisbon to Fortaleza', 'cable'),
    big(D4, '58 ms', 'round trip between the two landing stations, down from 112.'),
    list(D4, 'Landing stations', [['Lisbon', 'Existing building, new power feed'], ['Praia', 'Branching unit and a repeater every 70 km'], ['Fortaleza', 'Shared with three other cables']]),
    bars(D4, 'Capacity by year, in terabits', [['2027', 40], ['2028', 96], ['2029', 180], ['2030', 240]]),
  ] },
  { id: 'crew', name: 'New crew handbook', when: '9 December', hue: 88, chroma: 0.17, font: 'Bricolage', d: D5, people: 6, slides: [
    cover(D5, 'New crew handbook', 'Your first two weeks', 'compass'),
    list(D5, 'Week one', [['Monday', 'Meet your watch and learn the ropes'], ['Wednesday', 'First harbour sail, half a day'], ['Friday', 'Safety drill in the pool']]),
    quote(D5, 'Ask. Nobody here learned this alone.', 'Every skipper, on day one'),
  ] },
  { id: 'orbit', name: 'Field notes from orbit', when: '2 December', hue: 258, chroma: 0.05, font: 'Inter', d: D6, people: 1, slides: [
    S_(D6, [P(0, 0, 1600, 900, 'earth'), T(860, 330, 680, 'Field notes from orbit', 118, { wt: 500, lh: 1.02 }), T(864, 740, 600, 'Mission day 41', 30, { wt: 400 })]),
    big(D6, '16', 'sunrises every day. The crew keeps London time.'),
    split(D6, 'The dark side is busy', 'Fishing fleets show up as green points, brighter than the cities behind them.', 'earth'),
  ] },
  { id: 'hiring', name: 'Spring hiring plan', when: '28 November', hue: 5, chroma: 0.12, font: 'Inter', d: D7, people: 2, slides: [
    cover(D7, 'Spring hiring plan', 'Nine roles in three cities', 'lines'),
    list(D7, 'Open roles', [['Lisbon', 'Two engineers and a support lead'], ['Osaka', 'Country manager, designer, two in sales'], ['Remote', 'A technical writer and a recruiter']]),
    big(D7, '34 days', 'from first call to signed offer, on average.'),
  ] },
];
const blankDeck = (n) => ({ id: 'new' + n, name: 'Untitled presentation', when: 'Now', hue: 258, chroma: 0.02, font: 'Inter', d: D1, people: 1, slides: [S_(D1, [T(96, 340, 1300, '', 120, { wt: 600, ph: 'Title' }), T(100, 520, 1100, '', 40, { wt: 400, ph: 'Subtitle' })])] });
DECKS[0].slides[0].notes = 'Open with the renewals. Osaka comes last, so hold the question until then.';
