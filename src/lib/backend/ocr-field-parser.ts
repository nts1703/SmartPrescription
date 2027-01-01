export type ParsedField<T> = {
  value:T|null;
  raw:string|null;
  confidence:null;
  requiresReview:true;
};

function field<T>(
  value:T|null,
  raw:string|null=null
):ParsedField<T>{

  return {
    value,
    raw,
    confidence:null,
    requiresReview:true
  };
}

function decimal(value:string) {

  const normalized=value.replace(',','.');

  if(!/^\d+(?:\.\d+)?$/.test(normalized)){
    return null;
  }

  const n=Number(normalized);

  return Number.isFinite(n)&&n>0
    ? n
    : null;
}

// OCR may drop accents on time labels. Only consider these variants for
// ambiguous rows, never as input for automatic numeric dose extraction.
export function isStrokeSchedule(line: string): boolean {
  return /[|\\]/u.test(line) &&
    /^(?:s[áa]ng|tr[ưu]a|chi[ềée]u|t[ốo]i)\s*[:=]\s*[01|\\](?=\s|[,;]|$)/iu.test(line);
}

// Recover only a provisional count, never turn a stroke into a numeric dose.
// Require an explicit 1, a single complete row and distinct time labels.
function strokeFrequency(line:string, prior:string):number|null {
  if (!/[|\\]/u.test(line) ||
      /sáng|trưa|chiều|tối|lần|liều|khi\s*cần|nếu|cách\s*ngày|hoặc|tùy|mỗi/iu.test(prior)) return null;
  if (isStrokeSchedule(line)) {
    if (/(?:^|\s)(?:sang|trua|chi[ée]u|toi|lan|lieu|khi can|neu|cach ngay|hoac|tuy|moi)(?=\s|[:=]|$)/iu.test(prior)) return null;
    line = line.replace(/(?<!\p{L})(sang|trua|chi[ée]u|toi)(?=\s*[:=])/giu, label =>
      /^s/iu.test(label) ? 'sáng' : /^tr/iu.test(label) ? 'trưa' :
      /^c/iu.test(label) ? 'chiều' : 'tối');
  }
  const parts=line.replace(/^cách dùng\s*[:=]\s*/iu,'')
    .split(/(?:\s*[,;]\s*|\s+)(?=(?:sáng|trưa|chiều|tối)(?:\s|[:=]))/iu);
  if(parts.length<2 || parts.length>4) return null;
  const labels=new Set<string>();
  let count=0, explicit=false;
  for(const part of parts){
    const m=/^(sáng|trưa|chiều|tối)(?:\s*[:=]\s*|\s+)([01|\\])$/iu.exec(part.trim());
    if(!m) return null;
    labels.add(m[1].toLowerCase());
    if(m[2]==='1') explicit=true;
    if(m[2]!=='0') count++;
  }
  return explicit && labels.size===parts.length ? count : null;
}

export function parseOcrFields(raw:string){

  const source=raw.normalize('NFC');
  // Only accept missing accents in a complete, standalone pair of labels.
  // Each replacement preserves offsets for the original OCR evidence.
  const pair=/^Ngày[ \t]+\d+[ \t]+l[ầa]n,[ \t]+m[ỗôo]i[ \t]+l[ầa]n[ \t]+\d+(?:[.,]\d+)?[ \t]+(?:viên|gói|ống|ml)$/iu.test(source);
  const text=pair ? source.replace(/lan/giu,'lần').replace(/m[ôo]i/giu,'mỗi') : source;
  const uncertain=/Ngày[ \t]+\d+[ \t]+[lt][ầa]n,[ \t]+m\p{L}i[ \t]+[lt][ầa]n[ \t]+\d/iu;
  const valid=/Ngày[ \t]+\d+[ \t]+lần,[ \t]+mỗi[ \t]+lần[ \t]+\d/iu;
  const uncertainLabel=!pair && source.split(/[\r\n\u2028\u2029]/u)
    .some(line=>uncertain.test(line) && !valid.test(line));
  // V5476 - Exclude explicit quantity spans
// from strength recognition.


// Exclude unclear schedule suffixes without damaging a preceding concentration.
const strengthSource = text.replace(
    /Ngày[ \t]+\d+[ \t]+[lt][ầa]n,[ \t]+m\p{L}i[ \t]+[lt][ầa]n[ \t]+\d.*/giu,
    part => uncertainLabel && !valid.test(part) ? ' '.repeat(part.length) : part
  )
    .split(/(\r\n|[\n\r\u2028\u2029])/u)
    .map(line => line.replace(
        /(?<![\p{L}\d])(?:số\s*lượng|sl)(?:\s*[:=]\s*|\s+)[+-]?\d+(?:[.,]\d+)?\s*(vi\u00ean|\u1ed1ng|g\u00f3i|chai|l\u1ecd|ml)(?!\p{L})/giu,
        match => ' '.repeat(match.length)
    ))
    .join('');


  // Extract a single explicitly labelled value.
  // Multiple occurrences remain ambiguous.


const find = (pattern: RegExp, source = text) => {
    // V552.2B - Match each physical line independently.
    const matches = source
        .split(/\r\n|[\n\r\u2028\u2029]/u)
        .flatMap(line => [...line.matchAll(pattern)]);

    // Multiple matches remain ambiguous.
    return matches.length === 1
        ? matches[0]
        : null;
};


  const original=(m:RegExpMatchArray|null)=>m && pair && m.index!==undefined
    ? source.slice(m.index,m.index+m[0].length) : m?.[0] ?? null;

  const compound = /\d\s*(?:mg|mcg|g|iu|ui)\s*[+/]\s*\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|iu|ui)(?!\p{L})/iu.test(strengthSource);
  const strength=compound ? null : find(
  /(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*(mcg|\u00b5g|\u03bcg|mg|g|ml|iu|ui|%)(?![\p{L}\d])(?:\s*\/\s*(?:\d+(?:[.,]\d+)?\s*)?(?:ml|l|mg|g)(?![\p{L}\d]))?/giu,
  strengthSource.replace(/(?:mỗi\s*lần|sáng|trưa|chiều|tối)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*ml(?!\p{L})/giu, " "));

  const quantity=find(
    /(?<![\p{L}\d])(?:số\s*lượng|sl)(?:\s*[:=]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(vi\u00ean|\u1ed1ng|g\u00f3i|chai|l\u1ecd|ml)(?!\p{L})/giu
  );

  const intake=find(
    /(?:m\u1ed7i\s*l\u1ea7n|li\u1ec1u\s*m\u1ed7i\s*l\u1ea7n)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(vi\u00ean|\u1ed1ng|g\u00f3i|ml)(?!\p{L})/giu
  );

  const frequency=find(
    /(?<![\p{L}\d.,+\-])(?:(\d+)\s*lần\s*\/\s*ngày|ngày\s+(\d+)\s*lần)(?![\p{L}\d])/giu
  );

  const duration=find(
    /(?:trong|th\u1eddi\s*gian\s*d\u00f9ng\s*[:=]?)\s*(\d+)\s*ng\u00e0y(?!\p{L})/giu
  );

  const route=find(
    /(?:\u0111\u01b0\u1eddng\s*d\u00f9ng)\s*[:=]\s*(u\u1ed1ng|ti\u00eam|b\u00f4i|nh\u1ecf\s*m\u1eaft|nh\u1ecf\s*m\u0169i)(?!\p{L})/giu
  );

  const usage=find(
    /(?:c\u00e1ch\s*d\u00f9ng|h\u01b0\u1edbng\s*d\u1eabn\s*d\u00f9ng)\s*[:=]\s*([^\r\n]+)/giu
  );

  // Accept only a complete, single-line list. Never combine partial schedules.
  const lines=text.trim().split(/\r\n|[\n\r\u2028\u2029]/u);
  const scheduleLine=lines[lines.length-1];
  const prior=lines.slice(0,-1).join(' ');
  const parts=scheduleLine.replace(/^cách dùng\s*[:=]\s*/iu,'')
    .split(/[,;]\s*(?=(?:sáng|trưa|chiều|tối)\s)|\s+[-–]\s+/iu);
  const slots=parts.map(part=>part.trim().match(
    /^(sáng|trưa|chiều|tối)\s+(\d+(?:[.,]\d+)?)\s*(viên|ống|gói|ml|giọt)?$/iu
  ));
  const active=slots.filter(slot=>slot && decimal(slot[2])!==null);
  const first=active[0];
  const uniform=!/(?:sáng|trưa|chiều|tối|lần|liều|ngày|uống|dùng)/iu.test(prior) && parts.length>=2 && parts.length<=4 && !!first &&
    slots.every(slot=>slot && (slot[2]==='0'||decimal(slot[2])!==null)
      && (!slot[3] || slot[3].toLowerCase()===first[3]?.toLowerCase())) &&
    new Set(slots.map(slot=>slot?.[1].toLowerCase())).size===parts.length &&
    active.every(slot=>slot && decimal(slot[2])===decimal(first[2])
      && slot[3]?.toLowerCase()===first[3]?.toLowerCase());
  const hasSlots=/(?:sáng|trưa|chiều|tối)(?!\p{L})/iu.test(text);
  const indeterminateSchedule=uncertainLabel || isStrokeSchedule(scheduleLine) ||
    /khi\s*cần|cách\s*ngày|nếu|tùy\s*triệu\s*chứng|\bhoặc\b|\d\s*[-–]\s*\d/iu.test(text)
    || (hasSlots && !uniform)
    || (text.match(/mỗi\s*lần/giu)?.length??0)>1
    || (text.match(/\d+\s*lần(?!\p{L})/giu)?.length??0)>1;
  const schedule=uniform && !indeterminateSchedule ? first : null;
  const provisional = indeterminateSchedule && !frequency && !intake &&
    !uncertainLabel && !/\d\s*[-–]\s*\d/u.test(text)
      ? strokeFrequency(scheduleLine,prior) : null;
  const fallbackUsage=hasSlots || indeterminateSchedule ||
    /(?:^|[\s|])(?:uống\s+(?:sau|trước)\s+ăn|ngày\s+\d+\s*lần)/iu.test(text)
      ? uniform ? scheduleLine : source.trim() : null;

  return {

    rawText:raw,

    strengthText:field(
      strength?.[0].trim()??null,
      strength?.[0]??null
    ),

    quantity:field(
      quantity?decimal(quantity[1]):null,
      quantity?.[0]??null
    ),

    quantityUnit:field(
      quantity && decimal(quantity[1]) !== null
        ? quantity[2].toLowerCase()
        : null,
      quantity?.[0]??null
    ),

    dosePerIntake:field(
      indeterminateSchedule ? null : schedule ? decimal(schedule[2]) : intake?decimal(intake[1]):null,
      schedule ? scheduleLine : original(intake)
    ),


  doseUnit: field(
    indeterminateSchedule ? null : schedule ? schedule[3]?.toLowerCase()??null : intake && decimal(intake[1]) !== null
        ? intake[2].toLowerCase()
        : null,
    schedule ? scheduleLine : original(intake)
),


    frequencyPerDay:field(
    provisional ?? (schedule ? active.length : frequency && !indeterminateSchedule
      ? decimal(frequency[1]??frequency[2])
      : null),
    provisional !== null || schedule ? scheduleLine : original(frequency)
  ),

    durationDays:field(
      duration?decimal(duration[1]):null,
      duration?.[0]??null
    ),

    route:field(
      route?.[1].toLowerCase()??null,
      route?.[0]??null
    ),

    usageText:field(
      usage?.[1].trim()??fallbackUsage,
      usage?.[0]??fallbackUsage
    ),

    indeterminateSchedule,

    requiresReview:true
  };
}
