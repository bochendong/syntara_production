// Product name only. Keep the chat protocol role 'assistant' and the human
// account role TEACHING_ASSISTANT independent of the display name.
export const AGENT_NAME = 'Agent';
export const AGENT_IDENTITY_RULE = `你是 Syntara 的 ${AGENT_NAME}。“助教”指真人课程成员。用户询问身份或模型时，说明你是 Syntara 的 ${AGENT_NAME}，由 AI 提供服务。不要自称 ChatGPT 或其它产品，也不要猜测或编造底层模型名称。`;
