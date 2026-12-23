import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

const sidebars: SidebarsConfig = {
  strideSidebar: [
    "intro",
    {
      type: "category",
      label: "Using Stride",
      collapsed: false,
      items: ["activities", "analysis", "records", "fitness", "heatmap", "mcp"],
    },
    {
      type: "category",
      label: "File imports",
      collapsed: false,
      items: ["devices", "fit"],
    },
    {
      type: "category",
      label: "Running Stride",
      collapsed: false,
      items: ["setup", "operations"],
    },
  ],
};

export default sidebars;
