from django.core.management.base import BaseCommand, CommandError

from services.gemini_service import (
    GeminiServiceError,
    generate_text,
    get_gemini_api_key,
    get_gemini_client,
    get_gemini_model_name,
)

TEST_PROMPT = (
    'Explain what an e-commerce product knowledge assistant does in two sentences.'
)


class Command(BaseCommand):
    help = 'Verify Google Gemini API key configuration and connectivity.'

    def handle(self, *args, **options):
        try:
            get_gemini_api_key()
            model_name = get_gemini_model_name()
        except GeminiServiceError as exc:
            raise CommandError(f'Configuration error: {exc}') from exc

        self.stdout.write(
            f'GEMINI_API_KEY is configured. Testing Gemini connectivity with model "{model_name}"...'
        )

        try:
            client = get_gemini_client()
            response_text = generate_text(
                prompt=TEST_PROMPT,
                model=model_name,
                client=client,
            )
        except GeminiServiceError as exc:
            raise CommandError(f'Gemini connectivity test failed: {exc}') from exc

        self.stdout.write(self.style.SUCCESS('Gemini connectivity test succeeded!'))
        self.stdout.write(f'Prompt: {TEST_PROMPT}')
        self.stdout.write(f'Response:\n{response_text}')
