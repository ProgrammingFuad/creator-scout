import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  UIMessage,
} from 'ai';
import { INSTRUCTIONS } from '@/lib/prompt';
import { chatTools } from '@/lib/tools';

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    // Free-tier Gateway model; with paid credits, 'anthropic/claude-sonnet-4.6' is the upgrade
    model: 'openai/gpt-5-mini',
    instructions: INSTRUCTIONS,
    messages: await convertToModelMessages(messages),
    stopWhen: isStepCount(4),
    tools: chatTools,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: error => {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('rate-limited') || msg.includes('rate_limit')) {
          return 'The free-tier model is rate-limited right now — wait ~30 seconds and ask again.';
        }
        return 'Something went wrong answering that. Please try again.';
      },
    }),
  });
}
