"use client";

import { useState, useEffect } from "react";

interface Tool {
  name: string;
  description?: string;
  inputSchema?: any;
}

export default function ToolsPanel() {
  const [tools, setTools] = useState<Tool[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedTool, setExpandedTool] = useState<string | null>(null);

  useEffect(() => {
    fetchTools();
  }, []);

  const fetchTools = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/mcp?action=tools&server=reclaim-protocol");
      const data = await response.json();
      if (data.success) {
        setTools(data.data);
      }
    } catch (error) {
      console.error("Failed to fetch tools:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleTool = (toolName: string) => {
    setExpandedTool(expandedTool === toolName ? null : toolName);
  };

  if (loading) {
    return (
      <div className="p-4 text-center text-gray-500 dark:text-gray-400">
        Loading tools...
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-4 border-b border-gray-200 dark:border-gray-700">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Available Tools
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          {tools.length} tool{tools.length !== 1 ? "s" : ""} available
        </p>
      </div>

      <div className="divide-y divide-gray-200 dark:divide-gray-700">
        {tools.map((tool) => (
          <div
            key={tool.name}
            className="p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer"
            onClick={() => toggleTool(tool.name)}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <h3 className="font-medium text-gray-900 dark:text-gray-100">
                  {tool.name}
                </h3>
                {tool.description && (
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    {tool.description}
                  </p>
                )}
              </div>
              <svg
                className={`w-5 h-5 text-gray-400 transition-transform ${
                  expandedTool === tool.name ? "rotate-180" : ""
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </div>

            {expandedTool === tool.name && tool.inputSchema && (
              <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  Parameters:
                </p>
                <pre className="text-xs bg-gray-100 dark:bg-gray-900 p-2 rounded overflow-x-auto">
                  {JSON.stringify(tool.inputSchema, null, 2)}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>

      {tools.length === 0 && (
        <div className="p-4 text-center text-gray-500 dark:text-gray-400">
          No tools available
        </div>
      )}
    </div>
  );
}

