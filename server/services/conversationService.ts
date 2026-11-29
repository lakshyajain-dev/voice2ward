// Re-export the upgraded Human-to-Human Conversational Dialogue Engine while
// maintaining full compatibility with existing route & test imports.
export {
  detectPreferredReplyLang,
  runHumanDialogueTurn as handleConversationTurn,
  type ConversationDraftState,
  type ConversationHistoryItem,
  type ConversationQuickReply,
  type ConversationStage,
  type DialogueEmotion,
  type DialogueExpectation,
  type DraftUpdatesSnapshot,
  type HumanConversationInput as ConversationTurnInput,
  type HumanConversationResponse as ConversationTurnResponse,
  type UiActionCommand,
  type UiActionType,
} from './humanDialogueEngine';
