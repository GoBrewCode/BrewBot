import { Dynamic } from "@solidjs/web";
import {
  Activity,
  Blocks,
  Bot,
  BriefcaseBusiness,
  CalendarDays,
  CircleQuestionMark,
  Ellipsis,
  Folders,
  LayoutDashboard,
  Mail,
  MessageCircle,
  Settings,
  Sparkles,
  Store,
  Workflow,
} from "../../navigation-icons";

const pages = {
  agents: Bot,
  dashboard: LayoutDashboard,
  workflows: Workflow,
  tasks: MessageCircle,
  schedule: CalendarDays,
  usage: Activity,
  library: Folders,
  providers: Sparkles,
  crm: BriefcaseBusiness,
  // No board icon yet: reuses the workflow glyph until a brand shape is added.
  slpcBoard: Workflow,
  plugins: Blocks,
  email: Mail,
  more: Ellipsis,
  marketplace: Store,
  help: CircleQuestionMark,
  settings: Settings,
};

export function RailIcon(props: { name: keyof typeof pages; class?: string }) {
  return <Dynamic component={pages[props.name]} class={`rail-icon ${props.class ?? ""}`} aria-hidden="true" />;
}
