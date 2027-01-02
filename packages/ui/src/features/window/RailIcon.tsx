import { Dynamic } from "@solidjs/web";
import {
  Activity,
  Bot,
  BriefcaseBusiness,
  Building,
  CalendarDays,
  CircleQuestionMark,
  Ellipsis,
  Factory,
  Folders,
  Harness,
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
  skills: Sparkles,
  crm: BriefcaseBusiness,
  slpcBoard: Harness,
  office: Building,
  email: Mail,
  openFactory: Factory,
  more: Ellipsis,
  marketplace: Store,
  help: CircleQuestionMark,
  settings: Settings,
};

export function RailIcon(props: { name: keyof typeof pages; class?: string }) {
  return <Dynamic component={pages[props.name]} class={`rail-icon ${props.class ?? ""}`} aria-hidden="true" />;
}
