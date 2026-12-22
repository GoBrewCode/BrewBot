import type { ArticleBody } from "../body";
import { AgenticAIDefinition } from "./agentic-ai-definition";
import { AIAgentProductivity } from "./ai-agent-productivity";
import { AIAgentTutorial } from "./ai-agent-tutorial";
import { AIAgentWorkflows } from "./ai-agent-workflows";
import { AIAgentsExamples } from "./ai-agents-examples";
import { AIAgentsForContentCreation } from "./ai-agents-for-content-creation";
import { AIAgentsVsAgenticAI } from "./ai-agents-vs-agentic-ai";
import { AITeammatesVsAIChatbots } from "./ai-teammates-vs-ai-chatbots";
import { AIWorkspaceVsChat } from "./ai-workspace-vs-chat";
import { FixAgentErrors } from "./fix-agent-errors";
import { ImportGrokBotAgents } from "./import-grok-bot-agents";
import { ImportHermesAgents } from "./import-hermes-agents";
import { InstallBrewBotVPS } from "./install-openbot-vps";
import { IsBrewBotOpenSource } from "./is-openbot-open-source";
import { BrewBot101 } from "./openbot-101";
import { BrewBotHostedServers } from "./openbot-hosted-servers";
import { BrewBotMarketplace } from "./openbot-marketplace";
import { UpgradeBrewBotHostedServer } from "./upgrade-openbot-hosted-server";
import { WhatAreAIAgents } from "./what-are-ai-agents";
import { WhatsAppAIAgent } from "./whatsapp-ai-agent";
import { WtfIsBrewBot } from "./wtf-is-openbot";

export const GUIDE_BODIES: Readonly<Record<string, ArticleBody>> = {
  "ai-agents-for-content-creation": AIAgentsForContentCreation,
  "ai-agent-tutorial": AIAgentTutorial,
  "whatsapp-ai-agent": WhatsAppAIAgent,
  "upgrade-openbot-hosted-server": UpgradeBrewBotHostedServer,
  "is-openbot-open-source": IsBrewBotOpenSource,
  "fix-agent-errors": FixAgentErrors,
  "ai-agent-workflows": AIAgentWorkflows,
  "ai-agent-productivity": AIAgentProductivity,
  "ai-teammates-vs-ai-chatbots": AITeammatesVsAIChatbots,
  "ai-workspace-vs-chat": AIWorkspaceVsChat,
  "install-openbot-vps": InstallBrewBotVPS,
  "import-hermes-agents": ImportHermesAgents,
  "import-grok-bot-agents": ImportGrokBotAgents,
  "ai-agents-examples": AIAgentsExamples,
  "ai-agents-vs-agentic-ai": AIAgentsVsAgenticAI,
  "agentic-ai-definition": AgenticAIDefinition,
  "what-are-ai-agents": WhatAreAIAgents,
  "openbot-101": BrewBot101,
  "openbot-hosted-servers": BrewBotHostedServers,
  "openbot-marketplace": BrewBotMarketplace,
  "wtf-is-openbot": WtfIsBrewBot,
};
