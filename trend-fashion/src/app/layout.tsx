import type { Metadata } from "next";
import { Anton, Cormorant_Garamond, Noto_Sans_KR } from "next/font/google";
import { AccountProvider, KeyNotice } from "./Account";
import Nav from "./Nav";
import "./globals.css";

const noto = Noto_Sans_KR({
  variable: "--font-noto",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: "600",
});

// 시작 화면의 큰 글씨(MIX IT, OWN IT 등)
const anton = Anton({
  variable: "--font-anton",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Trend Fashion",
  description: "내 코디 룩북과 추천",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${noto.variable} ${cormorant.variable} ${anton.variable} antialiased`}>
      <body className="min-h-dvh">
        <AccountProvider>
          <Nav />
          <main className="px-5 pb-24 pt-6 lg:ml-52 lg:px-10 lg:pt-10">
            <KeyNotice />
            {children}
          </main>
        </AccountProvider>
      </body>
    </html>
  );
}
