import os
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.utils.text import slugify

ALLOWED_IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB


def validate_image_file(image):
    """Validate uploaded image file extension and size."""
    if not image:
        return
    ext = os.path.splitext(image.name)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        allowed = ', '.join(sorted(ALLOWED_IMAGE_EXTENSIONS))
        raise ValidationError(
            f'Unsupported image format "{ext}". Allowed formats: {allowed}.'
        )
    if image.size > MAX_IMAGE_SIZE_BYTES:
        raise ValidationError('Image file size must not exceed 5 MB.')


def generate_unique_slug(instance, source_text):
    """Generate a unique slug for a model instance within the field max_length."""
    max_length = instance._meta.get_field('slug').max_length
    base_slug = (slugify(source_text) or 'item')[:max_length]
    slug = base_slug
    model_class = instance.__class__
    counter = 1

    while model_class.objects.filter(slug=slug).exclude(pk=instance.pk).exists():
        suffix = f'-{counter}'
        slug = f'{base_slug[: max_length - len(suffix)]}{suffix}'
        counter += 1

    return slug


class Category(models.Model):
    """Product category for organizing the NexaCart catalog."""

    name = models.CharField(max_length=150, unique=True)
    slug = models.SlugField(max_length=170, unique=True, blank=True)
    description = models.TextField(blank=True)
    image = models.ImageField(
        upload_to='categories/',
        blank=True,
        null=True,
        validators=[validate_image_file],
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        verbose_name_plural = 'Categories'

    def __str__(self):
        return self.name

    def clean(self):
        if self.name:
            self.name = self.name.strip()
            if (
                Category.objects.filter(name__iexact=self.name)
                .exclude(pk=self.pk)
                .exists()
            ):
                raise ValidationError(
                    {'name': 'A category with this name already exists.'}
                )

    def save(self, *args, **kwargs):
        if self.name:
            self.name = self.name.strip()
        if not self.slug:
            self.slug = generate_unique_slug(self, self.name)
        super().save(*args, **kwargs)


class Product(models.Model):
    """E-commerce product with structured metadata and knowledge fields."""

    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True, blank=True)
    description = models.TextField()
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name='products',
    )
    brand = models.CharField(max_length=150)
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal('0.01'))],
    )
    original_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        blank=True,
        null=True,
        validators=[MinValueValidator(Decimal('0.01'))],
    )
    image = models.ImageField(
        upload_to='products/',
        blank=True,
        null=True,
        validators=[validate_image_file],
    )
    specifications = models.JSONField(default=dict, blank=True)
    warranty = models.TextField(blank=True)
    compatibility = models.TextField(blank=True)
    usage_instructions = models.TextField(blank=True)
    stock_quantity = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.brand})'

    def clean(self):
        errors = {}
        if self.price is not None and self.price <= 0:
            errors['price'] = 'Product price must be greater than zero.'
        if (
            self.original_price is not None
            and self.price is not None
            and self.original_price < self.price
        ):
            errors['original_price'] = (
                'Original price must not be lower than selling price.'
            )
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if self.name:
            self.name = self.name.strip()
        if self.brand:
            self.brand = self.brand.strip()
        if not self.slug:
            self.slug = generate_unique_slug(self, self.name)
        super().save(*args, **kwargs)
