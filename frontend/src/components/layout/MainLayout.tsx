import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

export function MainLayout() {
  return (
    <div className="h-screen overflow-hidden bg-[#f6f8fc] text-slate-900">
      <Sidebar />

      <div className="h-full pl-[248px] flex flex-col">
        <Header />

        <main style={{ height: "calc(100vh - 72px)", marginTop: 72, overflow: "hidden" }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}