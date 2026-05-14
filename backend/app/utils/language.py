"""
Language Detection Utility — MailAI
Detects Arabic, French, and English from email text.
"""
from langdetect import detect, LangDetectException
import re
import logging

logger = logging.getLogger(__name__)

# Arabic Unicode block range
_AR_PATTERN = re.compile(r'[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+')

# Common French indicator words (high-precision fallback)
_FR_WORDS = {
    'bonjour', 'bonsoir', 'merci', 'salut', 'madame', 'monsieur', 'cher',
    'chère', 'votre', 'notre', 'nous', 'vous', 'est', 'sont', 'avec',
    'pour', 'dans', 'sur', 'une', 'des', 'les', 'que', 'qui', 'comment',
    'quand', 'où', 'pourquoi', 'bien', 'très', 'aussi', 'mais', 'donc',
    'je', 'tu', 'il', 'elle', 'ils', 'elles', 'mon', 'ma', 'mes',
    'avoir', 'être', 'faire', 'aller', 'vouloir', 'pouvez', 'puis',
    'service', 'client', 'commande', 'livraison', 'remboursement',
    'produit', 'achat', 'paiement', 'facture', 'abonnement', 'aide',
}


def detect_language(text: str) -> str:
    """
    Detect the primary language of the given text.
    Returns: 'ar' | 'fr' | 'en'
    Priority: Arabic chars > langdetect > French keyword fallback > English default
    """
    if not text or not text.strip():
        return "en"

    sample = text[:800].strip()

    # 1. Arabic — detect via Unicode char ratio (most reliable)
    ar_chars = len(_AR_PATTERN.findall(sample))
    total_words = max(len(sample.split()), 1)
    # If more than 15% of words contain Arabic chars → Arabic
    if ar_chars / total_words >= 0.15:
        logger.debug(f"Language detected: ar (Arabic char ratio={ar_chars/total_words:.2f})")
        return "ar"

    # 2. Use langdetect library
    try:
        detected = detect(sample)
        logger.debug(f"langdetect result: {detected}")

        if detected == "ar":
            return "ar"
        if detected == "fr":
            return "fr"
        # langdetect sometimes confuses fr/es/it/pt — verify with keyword check
        if detected in ("es", "it", "pt", "ca"):
            # Could be French misidentified — run keyword check
            lower = sample.lower()
            words = set(re.findall(r'\b\w+\b', lower))
            fr_matches = words & _FR_WORDS
            if len(fr_matches) >= 3:
                logger.debug(f"Language upgraded to fr via keywords: {fr_matches}")
                return "fr"
        return "en"

    except LangDetectException:
        pass

    # 3. French keyword fallback (when langdetect fails on short texts)
    lower = sample.lower()
    words = set(re.findall(r'\b\w+\b', lower))
    fr_matches = words & _FR_WORDS
    if len(fr_matches) >= 2:
        logger.debug(f"Language detected: fr (keyword fallback, matches={fr_matches})")
        return "fr"

    return "en"


def get_language_label(lang_code: str) -> str:
    """Return human-readable label for a language code."""
    return {"ar": "العربية", "fr": "Français", "en": "English"}.get(lang_code, "English")


def is_rtl(lang_code: str) -> bool:
    """Return True if language is RTL (right-to-left)."""
    return lang_code == "ar"
