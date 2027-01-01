import sharp from 'sharp';
export const MAX_OCR_IMAGE_PIXELS = 25_000_000;

export type QualityReason =
  'INVALID_IMAGE' |
  'UNSUPPORTED_FORMAT' |
  'IMAGE_TOO_SMALL' |
  'IMAGE_TOO_LARGE' |
  'IMAGE_TOO_DARK' |
  'IMAGE_TOO_BRIGHT' |
  'LOW_CONTRAST';

  export const IMAGE_QUALITY_MESSAGES: Record<QualityReason, string> = {
  INVALID_IMAGE:
    'Ảnh không hợp lệ hoặc không thể đọc được. Vui lòng chọn ảnh khác.',

  UNSUPPORTED_FORMAT:
    'Định dạng ảnh không được hỗ trợ. Vui lòng sử dụng JPG, PNG hoặc WEBP.',

  IMAGE_TOO_SMALL:
    'Ảnh có độ phân giải quá thấp. Vui lòng tải ảnh có cạnh ngắn tối thiểu 300 px và cạnh dài tối thiểu 600 px.',

  IMAGE_TOO_LARGE:
    'Kích thước ảnh quá lớn. Vui lòng chọn ảnh có độ phân giải phù hợp.',

  IMAGE_TOO_DARK:
    'Ảnh quá tối. Vui lòng chụp lại ảnh trong điều kiện đủ ánh sáng.',

  IMAGE_TOO_BRIGHT:
    'Ảnh quá sáng. Vui lòng tránh ánh sáng mạnh hoặc phản chiếu trực tiếp.',

  LOW_CONTRAST:
    'Ảnh có độ tương phản thấp. Vui lòng tải ảnh có nội dung rõ nét hơn.'
};

export function formatImageQualityReasons(
  reasons: readonly QualityReason[]
): string {
  return reasons.length > 0
    ? reasons.map(reason => IMAGE_QUALITY_MESSAGES[reason]).join(' ')
    : 'Ảnh không đáp ứng yêu cầu chất lượng. Vui lòng chọn ảnh khác.';
}

export type QualityMetrics = {
  width: number;
  height: number;
  mean: number;
  standardDeviation: number;
};

export function evaluateImageQuality(
  metrics: QualityMetrics
) {

  const reasons: QualityReason[] = [];

  const {
    width,
    height,
    mean,
    standardDeviation
  } = metrics;

  if (
    ![width,height,mean,standardDeviation]
      .every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    mean < 0 ||
    mean > 255 ||
    standardDeviation < 0 ||
    standardDeviation > 255
  ) {
    return {
      accepted:false,
      reasons:['INVALID_IMAGE'] as QualityReason[]
    };
  }

  if (
    Math.min(width,height) < 300 ||
    Math.max(width,height) < 600
  ) {
    reasons.push('IMAGE_TOO_SMALL');
  }

  if (width * height > MAX_OCR_IMAGE_PIXELS) {
    reasons.push('IMAGE_TOO_LARGE');
  }

  if (mean < 20) {
    reasons.push('IMAGE_TOO_DARK');
  }

  if (
    mean > 250 &&
    standardDeviation < 8
  ) {
    reasons.push('IMAGE_TOO_BRIGHT');
  }

  if (standardDeviation < 5) {
    reasons.push('LOW_CONTRAST');
  }

  return {
    accepted:reasons.length===0,
    reasons
  };
}

// Trial thresholds on the <=1000px thumbnail. Require repeated, narrow
// dark strokes across multiple rows so isolated dust or a frame won't qualify.
function hasSparseStrokes(gray:Buffer,width:number):boolean {
  let qualifyingRows=0;
  for(let start=0;start<gray.length;start+=width){
    let strokes=0;
    let falling=-1;
    for(let x=1;x<width;x++){
      const delta=gray[start+x]-gray[start+x-1];
      if(delta<=-60) falling=x;
      if(delta>=60 && falling>=0){
        const span=x-falling;
        falling=-1;
        if(span>=2 && span<=16 && ++strokes>=6){
          if(++qualifyingRows>=6) return true;
          break;
        }
      }
    }
  }
  return false;
}

export async function inspectImage(
  input:Buffer
) {

  try {

    const image = sharp(input, {
      limitInputPixels: MAX_OCR_IMAGE_PIXELS,
      failOn: 'error'
    });

    const metadata=await image.metadata();

    if (
      !metadata.format ||
      !['jpeg','png','webp'].includes(
        metadata.format
      ) ||
      (metadata.pages??1)>1
    ) {
      return {
        accepted:false,
        reasons:['UNSUPPORTED_FORMAT'] as QualityReason[],
        metrics:null
      };
    }

    if (!metadata.width || !metadata.height) {
      return {
        accepted:false,
        reasons:['INVALID_IMAGE'] as QualityReason[],
        metrics:null
      };
    }

    const {data,info}=await image
      .rotate()
      .flatten({
        background:'#ffffff'
      })
      .resize({
        width:1000,
        height:1000,
        fit:'inside',
        withoutEnlargement:true
      })
      .greyscale()
      .raw()
      .toBuffer({resolveWithObject:true});

    let sum=0;
    let squares=0;
    for(let i=0;i<data.length;i++){
      const value=data[i];
      sum+=value;
      squares+=value*value;
    }
    const mean=sum/data.length;
    const variance=(squares-sum*mean)/Math.max(1,data.length-1);

    const metrics: QualityMetrics = {
      width: metadata.width,
      height: metadata.height,
      mean,
      standardDeviation: Math.sqrt(Math.max(0,variance))
    };

    const decision=evaluateImageQuality(metrics);
    if(!decision.accepted && mean>250 && info.channels===1 &&
       decision.reasons.every(r=>r==='IMAGE_TOO_BRIGHT' || r==='LOW_CONTRAST') &&
       hasSparseStrokes(data,info.width)){
      return {accepted:true,reasons:[] as QualityReason[],metrics};
    }
    return {...decision,metrics};

  } catch (error: unknown) {
    const message =
        error instanceof Error ? error.message : '';

    const reason: QualityReason =
        /pixel limit/i.test(message)
            ? 'IMAGE_TOO_LARGE'
            : 'INVALID_IMAGE';

    return {
        accepted: false,
        reasons: [reason],
        metrics: null
    };
}
}
