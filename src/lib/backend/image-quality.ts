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

    const stats=await image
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
      .toBuffer()
      .then(buffer=>sharp(buffer).stats());

    const channel=stats.channels[0];

    const metrics: QualityMetrics = {
      width: metadata.width,
      height: metadata.height,
      mean: channel.mean,
      standardDeviation: channel.stdev
    };

    return {
      ...evaluateImageQuality(metrics),
      metrics
    };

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
