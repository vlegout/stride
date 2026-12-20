import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import FitnessOverview from "./FitnessOverview";

const meta = {
  title: "Components/FitnessOverview",
  component: FitnessOverview,
  tags: ["autodocs"],
  args: {
    focus: null,
    onFocus: fn(),
    scores: [
      { date: "2026-01-01", overall: 56, running: 30, cycling: 18, swimming: 8 },
      { date: "2026-01-02", overall: 62, running: 37, cycling: 19, swimming: 6 },
      { date: "2026-01-03", overall: 60, running: 35, cycling: 20, swimming: 5 },
    ],
  },
} satisfies Meta<typeof FitnessOverview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Running: Story = { args: { focus: "running" } };
export const LowValues: Story = {
  args: { scores: [{ date: "2026-01-01", overall: 3, running: 3, cycling: 0, swimming: 0 }] },
};
