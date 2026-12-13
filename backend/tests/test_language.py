import pytest

from app.utils.language import detect_language


@pytest.mark.parametrize(
    "text, expected",
    [
        ("مرحباً، أريد معرفة ساعات العمل وكيف يمكنني التواصل مع الدعم؟", "ar"),
        ("Hello, I would like to know your working hours and how to reach support.", "en"),
        ("Bonjour, je voudrais savoir où en est ma commande et la livraison, merci.", "fr"),
    ],
)
def test_detects_supported_languages(text, expected):
    assert detect_language(text) == expected


@pytest.mark.parametrize("empty", ["", "   ", None])
def test_empty_input_defaults_to_english(empty):
    assert detect_language(empty) == "en"


def test_mixed_text_with_mostly_arabic_is_arabic():
    assert detect_language("طلب refund للمنتج رقم 123 من فضلكم") == "ar"
