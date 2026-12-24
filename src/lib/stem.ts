const IRREGULAR = new Map(
  `am be|is be|are be|was be|were be|been be|being be|has have|had have|does do|did do|done do|went go|gone go|said say|made make|came come|took take|taken take|saw see|seen see|knew know|known know|got get|gotten get|gave give|given give|found find|thought think|told tell|became become|left leave|felt feel|brought bring|began begin|begun begin|kept keep|held hold|wrote write|written write|stood stand|heard hear|meant mean|met meet|ran run|paid pay|sat sit|spoke speak|spoken speak|lay lie|lain lie|laid lay|led lead|grew grow|grown grow|lost lose|fell fall|fallen fall|sent send|built build|understood understand|drew draw|drawn draw|broke break|broken break|spent spend|rose rise|risen rise|drove drive|driven drive|bought buy|wore wear|worn wear|chose choose|chosen choose|ate eat|eaten eat|slept sleep|flew fly|flown fly|fought fight|caught catch|taught teach|threw throw|thrown throw|sang sing|sung sing|drank drink|drunk drink|swam swim|swum swim|rang ring|rung ring|sprang spring|sprung spring|sank sink|sunk sink|shrank shrink|shrunk shrink|hid hide|hidden hide|bit bite|bitten bite|shook shake|shaken shake|woke wake|woken wake|awoke awake|stole steal|stolen steal|froze freeze|frozen freeze|swore swear|sworn swear|tore tear|torn tear|bore bear|borne bear|born bear|beaten beat|blew blow|blown blow|forgot forget|forgotten forget|forgave forgive|forgiven forgive|rode ride|ridden ride|strode stride|struck strike|stricken strike|stuck stick|stung sting|swung swing|clung cling|flung fling|slung sling|wrung wring|hung hang|dug dig|won win|spun spin|shone shine|shot shoot|lit light|slid slide|fled flee|bled bleed|bred breed|fed feed|sped speed|crept creep|leapt leap|leant lean|dreamt dream|burnt burn|learnt learn|spelt spell|spilt spill|smelt smell|dwelt dwell|knelt kneel|wept weep|swept sweep|sought seek|bound bind|wound wind|ground grind|bade bid|bidden bid|forbade forbid|forbidden forbid|sewn sew|sown sow|shown show|mown mow|trod tread|trodden tread|wove weave|woven weave|slew slay|slain slay|smote smite|smitten smite|men man|women woman|children child|feet foot|teeth tooth|geese goose|mice mouse|lice louse|oxen ox|wolves wolf|knives knife|wives wife|lives life|leaves leaf|loaves loaf|thieves thief|halves half|calves calf|shelves shelf|selves self|scarves scarf|hooves hoof|better good|best good|worse bad|worst bad|further far|farther far|furthest far|less little|least little|elder old|eldest old|people person|dying die|lying lie|tying tie`
    .split('|')
    .map((p) => p.split(' ') as [string, string]),
);

/** Forms to try, from the word as printed to its likely root: "hurried" gives hurried, hurry. */
export function candidates(raw: string): string[] {
  const w = raw.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/'s$|s'$/, (m) => (m === "s'" ? 's' : ''));
  const out = [w];
  const add = (...x: string[]) => out.push(...x);
  const irregular = IRREGULAR.get(w);
  if (irregular) out.unshift(irregular);
  const twin = (s: string) => (/(.)\1$/.test(s) ? [s.slice(0, -1)] : []);
  if (/ies$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/es$/.test(w)) add(w.slice(0, -2), w.slice(0, -1));
  if (/s$/.test(w) && !/ss$/.test(w)) add(w.slice(0, -1));
  if (/ied$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/ed$/.test(w)) add(w.slice(0, -1), w.slice(0, -2), ...twin(w.slice(0, -2)));
  if (/ing$/.test(w)) add(w.slice(0, -3), w.slice(0, -3) + 'e', ...twin(w.slice(0, -3)));
  if (/ier$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/iest$/.test(w)) add(w.slice(0, -4) + 'y');
  if (/er$/.test(w)) add(w.slice(0, -2), w.slice(0, -1), ...twin(w.slice(0, -2)));
  if (/est$/.test(w)) add(w.slice(0, -3), w.slice(0, -2), ...twin(w.slice(0, -3)));
  if (/ily$/.test(w)) add(w.slice(0, -3) + 'y');
  if (/ly$/.test(w)) add(w.slice(0, -2));
  if (w.includes('-')) add(w.replaceAll('-', ''), ...w.split('-').reverse());
  return [...new Set(out.filter((x) => x.length > 1 || x === 'a' || x === 'i'))];
}
