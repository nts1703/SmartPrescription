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

export function parseOcrFields(raw:string){

  const text=raw.normalize('NFC');
  // V5476 - Exclude explicit quantity spans
// from strength recognition.


const strengthSource = text
    .split(/(\r\n|[\n\r\u2028\u2029])/u)
    .map(line => line.replace(
        /(?:s\u1ed1\s*l\u01b0\u1ee3ng|sl)\s*[:=]\s*[+-]?\d+(?:[.,]\d+)?\s*(vi\u00ean|\u1ed1ng|g\u00f3i|chai|l\u1ecd|ml)(?!\p{L})/giu,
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


  const strength=find(
  /(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*(mcg|\u00b5g|\u03bcg|mg|g|ml|iu)(?![\p{L}\d])(?:\s*\/\s*(?:\d+(?:[.,]\d+)?\s*)?(?:ml|l|mg|g))?/giu,
  strengthSource);

  const quantity=find(
    /(?:s\u1ed1\s*l\u01b0\u1ee3ng|sl)\s*[:=]\s*(\d+(?:[.,]\d+)?)\s*(vi\u00ean|\u1ed1ng|g\u00f3i|chai|l\u1ecd|ml)(?!\p{L})/giu
  );

  const intake=find(
    /(?:m\u1ed7i\s*l\u1ea7n|li\u1ec1u\s*m\u1ed7i\s*l\u1ea7n)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(vi\u00ean|\u1ed1ng|g\u00f3i|ml)(?!\p{L})/giu
  );

  const frequency=find(
    /(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*l\u1ea7n\s*\/\s*ng\u00e0y/giu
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

  const indeterminateSchedule=
    /khi\s*c\u1ea7n|c\u00e1ch\s*ng\u00e0y|n\u1ebfu\s*\u0111au|t\u00f9y\s*tri\u1ec7u\s*ch\u1ee9ng/iu
      .test(text);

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
      intake?decimal(intake[1]):null,
      intake?.[0]??null
    ),


  doseUnit: field(
    intake && decimal(intake[1]) !== null
        ? intake[2].toLowerCase()
        : null,
    intake?.[0] ?? null
),


    frequencyPerDay:field(
    frequency && !indeterminateSchedule
      ? decimal(frequency[1])
      : null,
    frequency?.[0] ?? null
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
      usage?.[1].trim()??null,
      usage?.[0]??null
    ),

    indeterminateSchedule,

    requiresReview:true
  };
}
