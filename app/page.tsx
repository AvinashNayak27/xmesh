import MCPChat from "@/components/MCPChat";
import ToolsPanel from "@/components/ToolsPanel";
import AuthGuard from "@/components/AuthGuard";
import UserProfile from "@/components/UserProfile";
import Image from "next/image";

export default function Home() {
  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900">
        <main className="flex w-full h-screen">
          {/* Main Chat Area */}
          <div className="flex-1 flex flex-col p-6">
            <div className="mb-6">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-3">
                  <Image
                    src="/logo.png"
                    alt="xMesh Logo"
                    width={48}
                    height={48}
                    className="rounded-lg"
                  />
                  <div>
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
                      xMesh
                    </h1>
                    <p className="text-gray-600 dark:text-gray-400 text-sm">
                      Pay, prove, and verify — through one unified mesh
                    </p>
                  </div>
                </div>
                {/* User Profile Icon */}
                <div className="flex-shrink-0">
                  <UserProfile />
                </div>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <MCPChat />
            </div>
          </div>

          {/* Tools Sidebar */}
          <div className="w-80 border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex flex-col">
            <ToolsPanel />
          </div>
        </main>
      </div>
    </AuthGuard>
  );
}
