from decimal import Decimal

from rest_framework import serializers

from .models import Category, Product


class CategorySummarySerializer(serializers.ModelSerializer):
    """Compact category representation embedded in product responses."""

    class Meta:
        model = Category
        fields = ('id', 'name', 'slug', 'is_active')


class CategorySerializer(serializers.ModelSerializer):
    """Full serializer for managing product categories."""

    product_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = (
            'id',
            'name',
            'slug',
            'description',
            'image',
            'is_active',
            'product_count',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'slug', 'product_count', 'created_at', 'updated_at')

    def get_product_count(self, obj):
        if hasattr(obj, 'product_count'):
            return obj.product_count
        return obj.products.count()

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Category name cannot be blank.')
        queryset = Category.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError(
                'A category with this name already exists.'
            )
        return cleaned


class ProductListSerializer(serializers.ModelSerializer):
    """Lightweight product serializer for catalog listing endpoints."""

    category = CategorySummarySerializer(read_only=True)

    class Meta:
        model = Product
        fields = (
            'id',
            'name',
            'slug',
            'category',
            'brand',
            'price',
            'original_price',
            'image',
            'stock_quantity',
            'is_active',
            'created_at',
        )


class ProductSerializer(serializers.ModelSerializer):
    """Detailed product serializer for creation, updates, and retrieval."""

    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all())

    class Meta:
        model = Product
        fields = (
            'id',
            'name',
            'slug',
            'description',
            'category',
            'brand',
            'price',
            'original_price',
            'image',
            'specifications',
            'warranty',
            'compatibility',
            'usage_instructions',
            'stock_quantity',
            'is_active',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'slug', 'created_at', 'updated_at')

    def validate_price(self, value):
        if value <= Decimal('0.00'):
            raise serializers.ValidationError('Product price must be greater than zero.')
        return value

    def validate_specifications(self, value):
        if value is not None and not isinstance(value, dict):
            raise serializers.ValidationError('Specifications must be a JSON object.')
        return value

    def validate(self, attrs):
        price = attrs.get('price', getattr(self.instance, 'price', None))
        original_price = attrs.get(
            'original_price', getattr(self.instance, 'original_price', None)
        )

        if original_price is not None and price is not None and original_price < price:
            raise serializers.ValidationError(
                {'original_price': 'Original price must not be lower than selling price.'}
            )
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['category'] = CategorySummarySerializer(
            instance.category, context=self.context
        ).data
        return data
