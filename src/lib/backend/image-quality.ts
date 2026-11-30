import sharp from 'sharp';

export type QualityReason =
  'INVALID_IMAGE' |
  'UNSUPPORTED_FORMAT' |
  'IMAGE_TOO_SMALL' |
  'IMAGE_TOO_LARGE' |
  'IMAGE_TOO_DARK' |
  'IMAGE_TOO_BRIGHT' |
  'LOW_CONTRAST';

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
    standardDeviation < 0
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

  if (width*height > 40000000) {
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

    const image=sharp(input,{
      limitInputPixels:40000000,
      failOn:'error'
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

    const metrics={
      width:metadata.width,
      height:metadata.height,
      mean:channel.mean,
      standardDeviation:channel.stdev
    };

    return {
      ...evaluateImageQuality(metrics),
      metrics
    };

  }catch{

    return {
      accepted:false,
      reasons:['INVALID_IMAGE'] as QualityReason[],
      metrics:null
    };
  }
}
