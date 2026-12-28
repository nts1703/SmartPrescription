import { test, expect } from "@playwright/test";
for (const mode of ["guest", "account"] as const) {
  test(
    mode + " tạo, rà soát, xác nhận, phân tích và tra cứu",
    async ({ page }) => {
      if (mode === "guest") {
        await page.goto("/guest");
        await page.getByLabel(/Tôi đã đọc/).check();
        await page.getByRole("button", { name: /Bắt đầu \/ Làm mới/ }).click();
        await page
          .getByRole("link", { name: /Tải đơn thuốc trong phiên khách/ })
          .click();
      } else {
        const email = process.env.E2E_EMAIL,
          password = process.env.E2E_PASSWORD;
        if (!email || !password)
          throw new Error(
            "Cần E2E_EMAIL và E2E_PASSWORD của tài khoản thử nghiệm có hồ sơ.",
          );
        await page.goto("/login");
        await page.getByLabel("Email").fill(email);
        await page.getByLabel("Mật khẩu", { exact: false }).fill(password);
        await page
          .getByRole("button", { name: "Đăng nhập", exact: true })
          .last()
          .click();
        await expect(page).toHaveURL(/\/profile$/);
        await page.getByLabel(/Tôi đồng ý điều khoản/).check();
        await page.goto("/prescriptions/new");
      }
      await page.getByRole("button", { name: "Nhập thủ công" }).click();
      await page.getByLabel(/Tôi xác nhận dữ liệu/).check();
      await page.getByRole("button", { name: "Tạo đơn và nhập thuốc" }).click();
      const analyze = page.getByRole("button", { name: "Phân tích đơn thuốc" });
      await expect(analyze).toBeDisabled();
      await page.getByRole("button", { name: /Thêm dòng thuốc/ }).click();
      await page
        .getByLabel("Tên thuốc / tên tìm kiếm")
        .fill("Thuốc thử nghiệm");
      await page.getByRole("button", { name: "Lưu bản nháp" }).click();
      await page.getByLabel(/Tôi đã đối chiếu/).check();
      await page
        .getByRole("button", { name: "Xác nhận thông tin đơn" })
        .click();
      await page.getByLabel(/Tôi hiểu đây/).check();
      await analyze.click();
      await expect(
        page.getByRole("heading", { name: "Kết quả phân tích đơn thuốc" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Đối chiếu liều dùng" }),
      ).toBeVisible();
      await page.goto("/drugs");
      await page.getByLabel(/Từ khóa/).fill("Paracetamol");
      await expect(page).toHaveURL(/q=Paracetamol/);
      await expect(
        page
          .getByRole("heading", {
            name: /Paracetamol/i,
          })
          .or(page.getByText("Không tìm thấy thuốc phù hợp",{exact:true})).first(),
      ).toBeVisible();
    },
  );
}
