from django.conf import settings
from django.db import models


def build_conversation_title(question: str, max_length: int = 80) -> str:
    """Create a concise conversation title from the customer's first question."""
    cleaned = ' '.join((question or '').strip().split())
    if not cleaned:
        return 'Product Inquiry'
    if len(cleaned) <= max_length:
        return cleaned

    cutoff = max_length - 3
    truncated = cleaned[:cutoff].rsplit(' ', 1)[0].strip()
    if not truncated:
        truncated = cleaned[:cutoff].strip()
    return f'{truncated}...'


class Conversation(models.Model):
    """Customer chat session optionally scoped to a single product."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='conversations',
    )
    product = models.ForeignKey(
        'products.Product',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='conversations',
    )
    title = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        indexes = [
            models.Index(fields=['user', '-updated_at']),
            models.Index(fields=['user', 'is_active']),
        ]

    def __str__(self):
        return f'{self.title} ({self.user.username})'


class Message(models.Model):
    """Individual user or assistant message inside a Conversation."""

    class Role(models.TextChoices):
        USER = 'USER', 'User'
        ASSISTANT = 'ASSISTANT', 'Assistant'

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='messages',
    )
    role = models.CharField(max_length=20, choices=Role.choices)
    content = models.TextField()
    sources = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [
            models.Index(fields=['conversation', 'created_at']),
        ]

    def __str__(self):
        return f'{self.role} message in conversation {self.conversation_id}'
