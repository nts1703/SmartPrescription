import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  ClipboardCheck,
  FileImage,
  Pill,
  Search,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

const steps = [
  {
    icon: FileImage,
    number: "01",
    title: "Tải ảnh hoặc nhập đơn",
    text: "Bắt đầu từ ảnh đơn thuốc hoặc thêm từng thuốc bằng tay.",
  },
  {
    icon: ClipboardCheck,
    number: "02",
    title: "Rà soát từng dòng",
    text: "Đối chiếu tên thuốc, hàm lượng và cách dùng trước khi tiếp tục.",
  },
  {
    icon: ShieldCheck,
    number: "03",
    title: "Xem thông tin an toàn",
    text: "Đọc cảnh báo cùng dữ liệu nguồn và giới hạn của kết quả.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-10 pb-8">
      <section className="relative isolate overflow-hidden rounded-[2rem] border border-teal-100 bg-gradient-to-br from-white via-white to-teal-50 p-6 shadow-sm sm:p-10 lg:p-12">
        <div className="pointer-events-none absolute -right-20 -top-24 -z-10 h-80 w-80 rounded-full bg-teal-100/70 blur-3xl" />
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_.9fr]">
          <div className="animate-fade-up space-y-6">
            <Badge tone="info">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              Hỗ trợ rà soát đơn thuốc
            </Badge>
            <div className="max-w-2xl space-y-4">
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl lg:text-5xl lg:leading-[1.15]">
                Hiểu rõ đơn thuốc.{" "}
                <span className="text-teal-800">Rà soát an toàn hơn.</span>
              </h1>
              <p className="max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
                Tra cứu thuốc, kiểm tra lại thông tin trên đơn và xem các cảnh
                báo cần lưu ý trong một quy trình rõ ràng.
              </p>
            </div>

            <form
              action="/drugs"
              method="get"
              className="flex max-w-2xl flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:flex-row"
            >
              <label htmlFor="home-drug-search" className="sr-only">
                Tìm tên thuốc hoặc hoạt chất
              </label>
              <div className="flex min-h-12 flex-1 items-center gap-3 px-3">
                <Search className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                <input
                  id="home-drug-search"
                  name="q"
                  type="search"
                  placeholder="Nhập tên thuốc, hoạt chất hoặc số đăng ký"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
              </div>
              <Button type="submit" size="lg" className="sm:min-w-32">
                Tra cứu
              </Button>
            </form>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/prescriptions/new">
                <Button size="lg" className="w-full sm:w-auto">
                  <FileImage className="h-4 w-4" aria-hidden="true" />
                  Quét và kiểm tra đơn thuốc
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/guest">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  Dùng thử không cần đăng nhập
                </Button>
              </Link>
            </div>
          </div>

          <div className="animate-fade-up [animation-delay:100ms]">
            <Card className="card-lift overflow-hidden border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-6">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[.16em] text-teal-700">
                    Minh họa kết quả
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-slate-950">
                    Cảnh báo cần lưu ý
                  </h2>
                </div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-800">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <div className="space-y-3">
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
                  <div className="flex items-center gap-2">
                    <Badge tone="danger">Đỏ</Badge>
                    <span className="text-sm font-bold text-red-950">
                      Cần trao đổi với chuyên gia y tế
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-red-900/80">
                    Có thông tin cần được xem xét trước khi sử dụng thuốc.
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-center gap-2">
                    <Badge tone="warning">Vàng</Badge>
                    <span className="text-sm font-bold text-amber-950">
                      Kiểm tra thêm thông tin
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-amber-900/80">
                    Đọc kỹ ghi chú và đối chiếu với đơn gốc.
                  </p>
                </div>
              </div>
              <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
                Kết quả chỉ mang tính tham khảo và không thay thế tư vấn của
                bác sĩ hoặc dược sĩ.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section aria-label="Thông tin nền tảng" className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: Pill, value: "55.000+", label: "thuốc trong danh mục tra cứu" },
          { icon: ShieldCheck, value: "160.000+", label: "cặp tương tác được rà soát" },
          { icon: UsersRound, value: "3 bước", label: "từ nhập đơn đến xem kết quả" },
        ].map(({ icon: Icon, value, label }) => (
          <div key={label} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xl font-extrabold text-slate-950">{value}</p>
              <p className="text-sm text-slate-600">{label}</p>
            </div>
          </div>
        ))}
      </section>

      <Alert tone="warning" title="Thông tin tham khảo về thuốc">
        SmartPrescription hỗ trợ tra cứu và rà soát dữ liệu. Hệ thống không
        chẩn đoán, kê đơn hoặc thay thế lời khuyên của bác sĩ và dược sĩ. Không
        tự ý thay đổi phác đồ điều trị.
      </Alert>

      <section className="space-y-5">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-teal-800">Bắt đầu đơn giản</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Quy trình 3 bước, thông tin minh bạch
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, number, title, text }) => (
            <Card key={number} className="card-lift animate-fade-up p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold tracking-widest text-slate-300">{number}</span>
              </div>
              <h3 className="mt-5 font-bold text-slate-950">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
