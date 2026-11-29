import sharp from "sharp";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

const root = path.resolve("data/evaluation/ocr");
const images = path.join(root, "images");
const truth = path.join(root, "ground_truth");

await mkdir(images, { recursive: true });
await mkdir(truth, { recursive: true });

const sets = [
    ["Paracetamol", "Vitamin C", "Cetirizine"],
    ["Amoxicillin", "Omeprazole", "Loratadine"],
    ["Metformin", "Amlodipine", "Losartan"],
    ["Cefuroxime", "Acetylcysteine", "Bromhexine"],
    ["Caffeine", "Paracetamol", "Vitamin B1"],
    ["Atorvastatin", "Bisoprolol", "Enalapril"],
    ["Gliclazide", "Metformin", "Simvastatin"],
    ["Esomeprazole", "Domperidone", "Simethicone"],
    ["Fexofenadine", "Montelukast", "Salbutamol"],
    ["Prednisolone", "Hydrochlorothiazide", "Vitamin D"]
];

const conditions = [
    "clear",
    "rotated",
    "blurred",
    "dark",
    "low_resolution"
];

const esc = s => s.replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const manifest = [];

for (let i = 0; i < sets.length; i++) {

    const sample = String(i + 1).padStart(3, "0");

    const lines = [
        "PHIẾU KIỂM THỬ OCR",
        "DỮ LIỆU TỔNG HỢP",
        `Mã mẫu: ${sample}`,
        "Không sử dụng để điều trị",
        "Danh sách tên thuốc kiểm thử",
        ...sets[i].map((name, index) =>
            `${index + 1}. ${name}`
        ),
        "Kết thúc phiếu kiểm thử"
    ];

    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg"
         width="1400" height="1050">
      <rect width="100%" height="100%" fill="white"/>
      <rect x="40" y="40" width="1320" height="970"
            fill="none" stroke="#cccccc" stroke-width="2"/>
      <g font-family="Arial, sans-serif" fill="black">
        ${lines.map((line, n) => `
          <text x="80" y="${120 + n * 95}"
                font-size="${n === 0 ? 48 : 40}"
                font-weight="${n === 0 ? "bold" : "normal"}">
            ${esc(line)}
          </text>
        `).join("")}
      </g>
    </svg>`;

    const original = await sharp(Buffer.from(svg))
        .png()
        .toBuffer();

    for (const condition of conditions) {

        const id = `${condition}_${sample}`;

        let pipeline = sharp(original);

        switch (condition) {

            case "rotated":
                pipeline = pipeline.rotate(
                    i % 2 === 0 ? 7 : -7,
                    { background: "#ffffff" }
                );
                break;

            case "blurred":
                pipeline = pipeline.blur(2.5);
                break;

            case "dark":
                pipeline = pipeline.modulate({
                    brightness: 0.48
                });
                break;

            case "low_resolution":
                pipeline = pipeline.resize({
                    width: 560
                });
                break;
        }

        await pipeline.png().toFile(
            path.join(images, `${id}.png`)
        );

        await writeFile(
            path.join(truth, `${id}.txt`),
            lines.join("\n"),
            "utf8"
        );

        manifest.push({
            id,
            originalSample: sample,
            condition,
            image: `images/${id}.png`,
            groundTruth: `ground_truth/${id}.txt`,
            expectedDrugNames: sets[i],
            synthetic: true
        });

        console.log(`CREATED ${id}`);
    }
}

await writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
);

console.log("TOTAL IMAGES:", manifest.length);
console.log("SYNTHETIC DATASET READY");