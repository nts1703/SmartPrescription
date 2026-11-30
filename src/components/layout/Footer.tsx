import React from "react";
import Link from "next/link";

export const Footer: React.FC = () => (
  <footer className="border-t border-slate-200 bg-white mt-12">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-600">
      <div className="space-y-1">
        <p className="font-bold text-slate-900">
          SmartPrescription — Hệ thống hỗ trợ đọc hiểu đơn thuốc &amp; cảnh báo an toàn dược chất
        </p>
        <p>
          Lưu ý y khoa: Thông tin hiển thị chỉ mang tính tham khảo hỗ trợ tra cứu, không thay thế chẩn đoán hay chỉ định của bác sĩ và dược sĩ.
        </p>
      </div>
      <div className="flex flex-wrap gap-4 shrink-0">
        <Link href="/guide" className="text-teal-700 hover:underline font-medium">
          Hướng dẫn sử dụng
        </Link>
        <Link href="/terms" className="text-teal-700 hover:underline font-medium">
          Điều khoản &amp; Miễn trừ
        </Link>
        <Link href="/drugs" className="text-teal-700 hover:underline font-medium">
          Tra cứu thuốc
        </Link>
      </div>
    </div>
  </footer>
);
