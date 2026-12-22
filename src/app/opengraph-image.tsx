import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Indrayani Distributor — B2B Pharma & Surgical Ordering Portal";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background: "linear-gradient(135deg, #0f766e 0%, #0d9488 55%, #064e3b 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              display: "flex",
              padding: "10px 22px",
              borderRadius: "9999px",
              background: "rgba(255,255,255,0.18)",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            B2B PHARMA &amp; SURGICAL WHOLESALE
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ fontSize: "72px", fontWeight: 800, lineHeight: 1.05 }}>
            Indrayani Distributor
          </div>
          <div style={{ fontSize: "32px", color: "#ccfbf1", maxWidth: "960px", lineHeight: 1.35 }}>
            Direct B2B Ordering Portal for Medical Shops, Hospitals &amp; Clinics · 4,200+
            Medicines &amp; Surgicals
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "2px solid rgba(255,255,255,0.2)",
            paddingTop: "24px",
            fontSize: "24px",
            color: "#99f6e4",
          }}
        >
          <span>Direct Wholesale Settlement · No Online Payment Gateway</span>
          <span>Authorized Stockist</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
