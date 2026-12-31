#!/usr/bin/env python3
"""Extract & normalize the user's uploaded TOEIC 3000 PDF into public/data/toeic-3000.json (v2)."""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PDF = "/home/antigravity/upload/f1f3b94d-925b-4b70-a744-fc354ebe031d/Danh-sach-3000-tu-vung-TOEIC.docx-k6y2lo.pdf"
OUT_JSON = ROOT / "public" / "data" / "toeic-3000.json"
SEED_JS = ROOT / "scripts" / "seed-words.mjs"

TOEIC_TOPICS = [
    "Office",
    "Finance & Banking",
    "HR & Recruitment",
    "Marketing & Sales",
    "Travel & Logistics",
    "Manufacturing",
    "Daily Business",
    "Technology & Media",
    "Dining, Health & Housing",
    "General",
]

VI_CHAR_RE = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    r"ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]"
)

POS_PATTERN = (
    r"(?:indefinite\s+article|definite\s+article|modal\s+v\.|auxiliary\s+v\.|"
    r"noun|verb|number|exclamation|prefix|suffix|symbol|abbrev\.|abbr\.|"
    r"n\.|v\.|vt\.|vi\.|adj\.|adv\.|prep\.|conj\.|pron\.|det\.|num\.|art\.|int\.)"
)
POS_BLOCK_RE = re.compile(
    rf"^(?:{POS_PATTERN})(?:\s*[,;/]\s*(?:{POS_PATTERN}))*(?:\s*\([^)]{{1,25}}\))?",
    re.I,
)

EN_TOPIC_KEYWORDS = {
    "Finance & Banking": [
        "account", "audit", "balance", "bank", "bill", "bond", "borrow", "broker", "budget",
        "capital", "cash", "cheque", "coin", "commission", "cost", "credit", "currency",
        "debt", "deficit", "deposit", "dividend", "dollar", "earn", "economic", "economy",
        "equity", "euro", "expense", "fee", "finance", "financial", "fiscal", "fund", "income",
        "inflation", "insurance", "insure", "interest", "invest", "investor", "invoice", "lend",
        "liability", "loan", "margin", "monetary", "money", "mortgage", "owe", "payment",
        "pension", "portfolio", "price", "profit", "receipt", "refund", "reimburse", "revenue",
        "saving", "shareholder", "stock", "surplus", "tax", "transaction", "treasury",
        "valuation", "wealth", "withdraw", "bankrupt", "asset", "accounting", "wage",
    ],
    "HR & Recruitment": [
        "absent", "applicant", "application", "apply", "appoint", "apprentice", "attendance",
        "benefit", "bonus", "boss", "candidate", "career", "certificate", "certify",
        "compensation", "crew", "degree", "department", "dismiss", "division", "employ",
        "employee", "employer", "employment", "executive", "graduate", "hire", "human",
        "incentive", "intern", "interview", "job", "labor", "labour", "manager", "mentor",
        "nominate", "occupation", "orientation", "overtime", "payroll", "personnel", "position",
        "profession", "promote", "promotion", "qualify", "qualification", "recruit",
        "resign", "retire", "retirement", "resume", "salary", "shift", "skill", "staff",
        "supervisor", "talent", "terminate", "train", "training", "union", "vacant", "vacancy",
        "workforce", "workplace", "colleague", "unemployed", "worker",
    ],
    "Marketing & Sales": [
        "advertise", "advertisement", "advertising", "agency", "audience", "bargain", "bid",
        "brand", "brochure", "buyer", "campaign", "catalog", "catalogue", "client", "commercial",
        "compete", "competition", "competitor", "consumer", "coupon", "customer", "demand",
        "demographic", "discount", "display", "distribute", "distribution", "endorse", "exhibit",
        "exhibition", "flyer", "franchise", "goods", "launch", "logo", "loyalty", "market",
        "marketing", "merchandise", "merchant", "offer", "outlet", "pamphlet", "patron",
        "persuade", "poster", "pricing", "product", "publicity", "purchase", "quota", "retail",
        "sale", "sales", "sample", "sell", "shop", "shopping", "showcase", "slogan", "sponsor",
        "store", "strategy", "subscribe", "subscription", "survey", "target", "trend", "vendor",
        "warranty", "wholesale", "bargain", "buyer", "supermarket",
    ],
    "Travel & Logistics": [
        "aboard", "accommodation", "airline", "airplane", "airport", "aisle", "arrival",
        "arrive", "aviation", "baggage", "board", "boarding", "booking", "border", "bus",
        "cabin", "cargo", "carriage", "carrier", "charter", "coach", "commute", "container",
        "courier", "cruise", "customs", "delay", "deliver", "delivery", "depart", "departure",
        "destination", "detour", "dispatch", "dock", "driver", "export", "fare", "ferry",
        "flight", "freight", "gate", "harbor", "harbour", "highway", "hotel", "import",
        "inbound", "itinerary", "journey", "lane", "lobby", "locate", "location", "logistics",
        "luggage", "map", "mileage", "motel", "navigate", "overseas", "package", "parcel",
        "parking", "passenger", "passport", "pilot", "plane", "platform", "port", "postage",
        "rail", "railway", "reservation", "reserve", "resort", "route", "runway", "seat",
        "ship", "shipment", "shipping", "shuttle", "station", "suitcase", "taxi", "terminal",
        "ticket", "tour", "tourist", "traffic", "train", "transit", "transport",
        "transportation", "travel", "trip", "truck", "unpack", "unload", "vacation", "vehicle",
        "vessel", "visa", "voyage", "warehouse", "holiday",
    ],
    "Manufacturing": [
        "assemble", "assembly", "automate", "automation", "batch", "battery", "blade", "build",
        "chemical", "component", "construct", "construction", "conveyor", "craft", "defect",
        "defective", "durable", "electric", "electrical", "engine", "engineer", "engineering",
        "fabric", "fabricate", "facility", "factory", "fault", "fiber", "filter", "fixture",
        "fuel", "gear", "hazard", "helmet", "industrial", "industry", "inspect", "inspection",
        "install", "installation", "instrument", "inventory", "iron", "laboratory", "leak",
        "leather", "machine", "machinery", "maintain", "maintenance", "manufacture",
        "manufacturer", "material", "measure", "mechanic", "metal", "mill", "mine", "modify",
        "motor", "operate", "operation", "operator", "output", "packaging", "patent", "pipe",
        "plant", "plastic", "power", "precision", "produce", "production", "protective",
        "prototype", "quality", "raw", "recycle", "repair", "replace", "safety", "screw",
        "steel", "storage", "supply", "technical", "technician", "tool", "valve", "wire",
        "workshop", "cement", "coal", "cotton", "equipment",
    ],
    "Office": [
        "admin", "administration", "administrative", "agenda", "announce", "announcement",
        "appointment", "archive", "assistant", "attach", "attachment", "badge", "binder",
        "boardroom", "bulletin", "cabinet", "calendar", "chair", "clerk", "clipboard",
        "committee", "conference", "copy", "correspondence", "cubicle", "deadline", "desk",
        "directory", "document", "draft", "drawer", "envelope", "fax", "file", "filing",
        "folder", "form", "furniture", "inbox", "letter", "mail", "mailbox", "meeting",
        "memo", "memorandum", "minute", "note", "notebook", "notice", "office", "paper",
        "paperwork", "pen", "pencil", "photocopy", "post", "presentation", "print", "printer",
        "projector", "reception", "receptionist", "record", "register", "report", "room",
        "scanner", "secretary", "seminar", "sheet", "signature", "slide", "stamp", "stapler",
        "stationery", "submit", "supplies", "table", "task", "type", "workspace",
    ],
    "Daily Business": [
        "accept", "accommodate", "accomplish", "acknowledge", "address", "advise", "agree",
        "agreement", "alliance", "annual", "apologize", "approval", "approve", "arrange",
        "arrangement", "assess", "assist", "assistance", "associate", "assume", "attend",
        "authorize", "brief", "business", "calculate", "clarify", "clause", "collaborate",
        "commit", "commitment", "communicate", "communication", "company", "complaint",
        "comply", "compliance", "conclude", "conduct", "confirm", "confirmation", "consent",
        "consult", "consultant", "contract", "contribute", "cooperate", "coordinate",
        "corporate", "corporation", "correspond", "counsel", "deal", "decision", "delegate",
        "develop", "discuss", "discussion", "enclose", "enforce", "engage", "enterprise",
        "establish", "estimate", "evaluate", "execute", "expire", "extend", "feedback", "firm",
        "forecast", "formal", "goal", "grant", "guideline", "handle", "implement", "inform",
        "inquiry", "issue", "joint", "legal", "license", "manage", "management", "merge",
        "merger", "negotiate", "negotiation", "notify", "objective", "obligation", "official",
        "organize", "outline", "overview", "partner", "partnership", "permit", "plan", "policy",
        "postpone", "prepare", "priority", "procedure", "proceed", "project", "prompt",
        "proposal", "propose", "protocol", "provide", "quarterly", "recommend", "regulation",
        "reject", "remind", "renew", "renewal", "reply", "request", "resolve", "respond",
        "response", "responsible", "review", "revise", "schedule", "session", "sign",
        "solution", "specify", "statement", "status", "suggest", "summary", "support", "term",
        "update", "urgent", "verify", "client", "permission", "rule",
    ],
    "Technology & Media": [
        "algorithm", "app", "audio", "broadcast", "browser", "cable", "camera", "channel",
        "chip", "circuit", "click", "cloud", "code", "computer", "connect", "connection",
        "cyber", "data", "database", "device", "digital", "disk", "download", "edit",
        "editor", "electronic", "email", "file", "gadget", "hardware", "internet", "journal",
        "journalist", "keyboard", "laptop", "link", "magazine", "media", "memory", "message",
        "microphone", "mobile", "monitor", "mouse", "network", "news", "newspaper", "online",
        "password", "phone", "photo", "photograph", "podcast", "press", "program", "programmer",
        "publish", "publisher", "radio", "satellite", "screen", "search", "sensor", "server",
        "signal", "site", "smartphone", "software", "speaker", "studio", "system", "tablet",
        "tech", "technology", "telephone", "television", "tv", "upload", "video", "virtual",
        "virus", "web", "website", "wifi", "wireless", "cable", "article", "film", "movie",
    ],
    "Dining, Health & Housing": [
        "apartment", "apple", "bake", "bakery", "banana", "bath", "bathroom", "bed", "bedroom",
        "beef", "beer", "bread", "breakfast", "cafe", "cake", "cancer", "cheese", "chef",
        "chicken", "clinic", "coffee", "cook", "cooking", "cough", "cup", "dental", "dentist",
        "dessert", "diet", "dine", "dinner", "disease", "dish", "doctor", "drink", "drug",
        "eat", "egg", "exercise", "fever", "fish", "fitness", "flat", "floor", "flower", "food",
        "fruit", "garden", "garage", "gym", "health", "healthy", "hospital", "house", "household",
        "housing", "ill", "illness", "injury", "kitchen", "lease", "lemon", "lunch", "meal",
        "meat", "medical", "medicine", "menu", "milk", "nurse", "nutrition", "orange", "oven",
        "pain", "patient", "pharmacy", "pill", "plate", "pork", "potato", "recipe", "rent",
        "restaurant", "rice", "roof", "salad", "salt", "sandwich", "sick", "sleep", "soup",
        "spoon", "sugar", "symptom", "tea", "tenant", "treatment", "vegetable", "vitamin",
        "waiter", "waitress", "wall", "water", "wine", "window", "apartment", "estate", "property",
    ],
}

VI_TOPIC_KEYWORDS = {
    "Finance & Banking": [
        "ngân hàng", "tài khoản", "tiền tệ", "hóa đơn", "biên lai", "hoàn tiền", "ngân sách",
        "doanh thu", "lợi nhuận", "thuế", "cổ tức", "cổ phiếu", "thế chấp", "khoản vay",
        "cho vay", "vay mượn", "đầu tư", "chi phí", "số dư", "phí", "tiền lãi", "lãi suất",
        "đặt cọc", "phá sản", "bảo hiểm", "tài chính", "vốn", "tiền lương", "kiểm toán",
    ],
    "HR & Recruitment": [
        "nhân viên", "tuyển dụng", "ứng viên", "phỏng vấn", "nhân sự", "thăng chức",
        "từ chức", "nghỉ hưu", "phúc lợi", "tiền thưởng", "bảng lương", "giám đốc",
        "đồng nghiệp", "đào tạo", "kinh nghiệm", "bằng cấp", "trợ lý", "người quản lý",
        "thực tập", "ca làm", "lương", "lao động", "tuyển mộ", "hồ sơ xin việc",
    ],
    "Marketing & Sales": [
        "quảng cáo", "tiếp thị", "khách hàng", "bán lẻ", "bán sỉ", "chiết khấu", "giảm giá",
        "khuyến mãi", "thương hiệu", "chiến dịch", "đối thủ cạnh tranh", "người tiêu dùng",
        "phiếu giảm giá", "bảo hành", "khảo sát", "hàng hóa", "cửa hàng", "siêu thị",
        "triển lãm", "tờ rơi", "ra mắt", "nhà cung cấp", "doanh số", "mua sắm",
    ],
    "Travel & Logistics": [
        "sân bay", "chuyến bay", "máy bay", "hành lý", "khách sạn", "hải quan", "đặt chỗ",
        "khởi hành", "điểm đến", "lịch trình", "hộ chiếu", "vé", "vận chuyển", "giao hàng",
        "nhà kho", "lô hàng", "tàu hỏa", "xe buýt", "bến cảng", "chậm trễ", "du lịch",
        "hành khách", "kiện hàng", "chuyển phát", "xe tải", "nhập khẩu", "xuất khẩu", "biên giới",
    ],
    "Manufacturing": [
        "nhà máy", "sản xuất", "chế tạo", "lắp ráp", "máy móc", "bảo trì", "bảo dưỡng",
        "linh kiện", "nguyên liệu", "chất lượng", "an toàn", "đóng gói", "bao bì", "tồn kho",
        "kiểm tra", "thanh tra", "kỹ sư", "kỹ thuật", "sản lượng", "khuyết tật", "xưởng",
        "công nghiệp", "động cơ", "tái chế", "công cụ", "xây dựng", "thiết bị", "nhà xưởng",
    ],
    "Office": [
        "văn phòng", "cuộc họp", "máy in", "máy chiếu", "tài liệu", "thư mục", "hồ sơ",
        "văn phòng phẩm", "thông báo nội bộ", "cuộc hẹn", "hạn chót", "bàn làm việc",
        "tủ hồ sơ", "thư ký", "lễ tân", "chữ ký", "phong bì", "thư từ", "hội nghị", "hội thảo",
        "báo cáo", "bản ghi nhớ", "phòng họp", "bản nháp",
    ],
    "Daily Business": [
        "hợp đồng", "thỏa thuận", "đàm phán", "thương lượng", "phê duyệt", "xác nhận",
        "hợp tác", "điều phối", "đề xuất", "hoãn lại", "lịch trình", "phản hồi", "ước tính",
        "yêu cầu", "quy định", "chính sách", "đối tác", "dự án", "doanh nghiệp", "công ty",
        "thông báo", "cam kết", "giải pháp", "kế hoạch", "gia hạn", "tuân thủ",
    ],
    "Technology & Media": [
        "máy tính", "phần mềm", "phần cứng", "mạng", "internet", "dữ liệu", "cơ sở dữ liệu",
        "truyền thông", "báo chí", "tạp chí", "điện thoại", "màn hình", "bàn phím", "tải xuống",
        "tải lên", "phát sóng", "truyền hình", "điện tử", "kỹ thuật số", "trang web", "email",
        "tín hiệu", "vệ tinh", "máy ảnh", "video", "âm thanh", "chương trình máy tính",
    ],
    "Dining, Health & Housing": [
        "nhà hàng", "thức ăn", "thực phẩm", "bữa ăn", "đồ uống", "nấu ăn", "cà phê", "bánh",
        "bệnh viện", "bác sĩ", "y tá", "thuốc", "sức khỏe", "bệnh", "điều trị", "nha khoa",
        "căn hộ", "ngôi nhà", "thuê nhà", "phòng tắm", "nhà bếp", "phòng ngủ", "trái cây",
        "rau", "thịt", "cá", "nước uống", "khám bệnh", "thể dục", "dinh dưỡng", "bất động sản",
    ],
}


def load_curated_seed() -> dict[str, dict]:
    """Read curated examples/mnemonics/imageQueries from scripts/seed-words.mjs."""
    if not SEED_JS.exists():
        return {}
    text = SEED_JS.read_text(encoding="utf-8")
    m = re.search(r"export const SEED_WORDS\s*=\s*\[(.*?)\];", text, re.S)
    if not m:
        return {}
    body = m.group(1)
    curated: dict[str, dict] = {}
    for blk in re.findall(r"\{([^{}]+)\}", body):
        entry = {}
        for key in ["word", "ipa", "ipaUk", "pos", "topic", "viMeaning", "enDefinition", "exampleEn", "exampleVi", "mnemonic", "imageQuery"]:
            km = re.search(rf"{key}\s*:\s*'((?:\\'|[^'])*)'", blk)
            if km:
                entry[key] = km.group(1).replace("\\'", "'").strip()
        if "word" in entry:
            curated[entry["word"].lower()] = entry
    return curated


def normalize_ipa(raw: str) -> str:
    if not raw:
        return ""
    s = raw.strip()
    s = s.replace("́", "ˈ").replace("`", "ˈ").replace("'", "ˈ")
    s = re.sub(r"\s+", "", s)
    s = s.strip("/")
    if not s:
        return ""
    return f"/{s}/"


def normalize_pos(raw: str) -> str:
    if not raw:
        return ""
    s = re.sub(r"\s+", " ", raw.strip())
    return s.rstrip(",")


def slug_id(word: str) -> str:
    s = word.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def classify_topic(word: str, vi_meaning: str, curated_topic: str | None = None) -> str:
    if curated_topic and curated_topic in TOEIC_TOPICS and curated_topic != "General":
        return curated_topic

    w = word.lower().strip()
    vi = vi_meaning.lower().strip()
    w_tokens = re.findall(r"[a-z]+", w)

    best_topic = "General"
    best_score = 0

    for topic in TOEIC_TOPICS:
        if topic == "General":
            continue
        score = 0
        for kw in EN_TOPIC_KEYWORDS.get(topic, []):
            if w == kw or kw in w_tokens:
                score += 12
            elif len(kw) >= 5 and any(t.startswith(kw) or (len(t) >= 5 and kw.startswith(t)) for t in w_tokens):
                score += 6
        for vkw in VI_TOPIC_KEYWORDS.get(topic, []):
            if vkw in vi:
                score += 7 if " " in vkw else 4
        if score > best_score:
            best_score = score
            best_topic = topic

    return best_topic if best_score >= 4 else "General"


def split_en_vi_phrase(text: str) -> tuple[str, str]:
    """For phrase rows lacking POS/IPA, split cleanly into English phrase & Vietnamese meaning."""
    toks = text.split()
    split_idx = None
    for i, tok in enumerate(toks):
        if VI_CHAR_RE.search(tok):
            split_idx = i
            break
    if split_idx is None:
        return text.strip(), ""
    # Backtrack if the token right before is a common Vietnamese non-diacritic starter word
    vi_starters = {"cho", "lam", "con", "co", "di", "ra", "vao", "hay", "tu", "theo", "trong", "sau", "truoc", "nhu", "khi", "khong", "voi", "nhung", "cac"}
    while split_idx > 1 and toks[split_idx - 1].lower() in vi_starters and not toks[split_idx - 1].isascii():
        split_idx -= 1
    # Check if previous ascii word looks like "su", "lam", "noi", "di", "xe", "may" before diacritic Vietnamese
    vi_ascii_prev = {"lam", "su", "noi", "di", "xe", "may", "mua", "ban", "cho", "bo", "tin", "thu", "hoa", "tien", "ngay", "thang", "nam", "cong", "viec"}
    if split_idx > 1 and toks[split_idx - 1].lower() in vi_ascii_prev:
        split_idx -= 1
    return " ".join(toks[:split_idx]).strip(), " ".join(toks[split_idx:]).strip()


VI_NON_ACCENT_CONT = {
    "ai", "huy", "khen", "tranh", "qua", "ngang", "nghe", "cho", "quan", "nam",
    "nghi", "gan", "do", "la", "tai", "khi", "theo", "sao", "nhung", "cua",
    "nguoi", "xay", "thoi", "nha", "dat", "nuoc", "tieng", "may", "xe", "duong",
    "sinh", "trang", "chia",
}


def parse_row_text(text: str) -> tuple[str, str, str, str, str] | None:
    """Return (clean_word, pos, ipa, vi_meaning, note) or None if continuation/empty."""
    s = re.sub(r"\s+", " ", text).strip()
    if not s:
        return None

    first = s.split()[0]
    # Pure Vietnamese continuation rows
    if VI_CHAR_RE.search(first) or first.startswith(("(", ",", ";", "–", "-")):
        return None

    # Standalone non-diacritic Vietnamese continuation word (no POS, no IPA)
    if (
        len(s.split()) <= 3
        and not re.search(r"/.*/", s)
        and not re.search(rf"\b(?:{POS_PATTERN})\b", s, re.I)
        and first.lower() in VI_NON_ACCENT_CONT
    ):
        return None

    # Pure lowercase Vietnamese phrase with diacritics and no grammar markers
    if not re.search(r"/.*/", s) and not re.search(rf"\b(?:{POS_PATTERN})", s, re.I):
        if len(s.split()) >= 2 and all(VI_CHAR_RE.search(w) or w.lower() in VI_NON_ACCENT_CONT for w in s.split()[:2]):
            return None

    # Rejoin broken IPA like "ambition n. æm'biʃn/ hoài bão"
    s = re.sub(
        rf"({POS_PATTERN})\s+([a-zɑæɒɔəɛɜɪʊʌθðʃʒŋʤʧːˈˌ'`]+[a-zɑæɒɔəɛɜɪʊʌθðʃʒŋʤʧːˈˌ'` ]*)/",
        r"\1 /\2/",
        s,
    )

    note = ""
    ipa = ""
    pos = ""
    word_part = ""
    meaning = ""

    # Collapse spaces inside /.../ IPA block (also handle "/.../ or /.../")
    ipa_m = re.search(r"/([^/]{1,60})/(?:\s*(?:or|,)\s*/([^/]{1,60})/)?", s)
    if ipa_m:
        before = s[: ipa_m.start()].strip()
        ipa = normalize_ipa(ipa_m.group(1))
        meaning = s[ipa_m.end() :].strip()
        meaning = re.sub(r"^\s*(?:or|,)\s*/[^/]+/\s*", "", meaning).strip()

        best_pos_start = None
        for m in re.finditer(
            rf"\b(?:{POS_PATTERN})(?:\s*[,;/]\s*(?:{POS_PATTERN}))*(?:\s*\([^)]{{1,20}}\))?\s*$",
            before,
            re.I,
        ):
            best_pos_start = m.start()
            pos = normalize_pos(m.group(0))
            break
        if best_pos_start is not None:
            word_part = before[:best_pos_start].strip()
        else:
            m2 = re.search(rf"\s+((?:{POS_PATTERN})(?:[,;\s]+(?:{POS_PATTERN}))*)\s*$", before, re.I)
            if m2:
                word_part = before[: m2.start()].strip()
                pos = normalize_pos(m2.group(1))
            else:
                word_part = before
    else:
        # No IPA: check for POS token separating English headword from Vietnamese meaning
        pm = re.search(rf"\s+((?:{POS_PATTERN})(?:\s*[,;/]\s*(?:{POS_PATTERN}))*)\s+", s, re.I)
        if pm:
            word_part = s[: pm.start()].strip()
            pos = normalize_pos(pm.group(1))
            meaning = s[pm.end() :].strip()
        else:
            # Check trailing POS at end of line (e.g. "CD n.", "DVD n.", "the Web n.")
            pm_end = re.search(rf"\s+((?:{POS_PATTERN}|n|v|adj|adv|prep|conj|pron|det)\.?)\s*$", s, re.I)
            if pm_end and len(s[: pm_end.start()].strip().split()) <= 5:
                word_part = s[: pm_end.start()].strip()
                pos = normalize_pos(pm_end.group(1))
                if pos in {"n", "v", "adj", "adv", "prep", "conj", "pron", "det"}:
                    pos = f"{pos}."
                meaning = ""
            else:
                word_part, meaning = split_en_vi_phrase(s)

    if not word_part:
        return None

    # Handle well-known non-accented Vietnamese phrase boundaries inside headword
    for vi_phrase in [" sinh ra", " thay cho", " ngay khi", " bi om", " bi mat"]:
        if word_part.lower().endswith(vi_phrase):
            meaning = f"{vi_phrase.strip()} {meaning}".strip()
            word_part = word_part[: -len(vi_phrase)].strip()

    # Strip trailing parenthetical alias "(also ad, advert)" / "(BrE) (NAmE ...)" into note
    alias_notes = []
    while True:
        alias_m = re.search(r"\s*\(([^)]+)\)\s*$", word_part)
        if alias_m:
            alias_notes.insert(0, f"({alias_m.group(1).strip()})")
            word_part = word_part[: alias_m.start()].strip()
        else:
            break
    if alias_notes:
        note = " ".join(alias_notes)

    if VI_CHAR_RE.search(word_part):
        return None
    clean_word = re.sub(r"\s+", " ", word_part).strip(" ,;:-.")
    if not clean_word or len(clean_word) < 1 or len(clean_word) > 45:
        return None
    if not re.match(r"^[A-Za-z][A-Za-z0-9'’\-. /()]*$", clean_word):
        return None
    if clean_word.lower() in {"stt", "danh sách", "từ vựng"}:
        return None

    if clean_word not in {"I", "TV", "CD", "DVD", "OK", "ID", "IT", "HR", "PC", "VIP", "Mr", "Mrs", "Ms"} and len(clean_word) > 1:
        if clean_word[0].isupper() and clean_word[1:].islower():
            if clean_word not in {
                "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
                "January", "February", "March", "April", "May", "June", "July", "August",
                "September", "October", "November", "December", "Internet", "English",
            }:
                clean_word = clean_word.lower()

    meaning = re.sub(r"\s+", " ", meaning).strip(" ;")
    return clean_word, pos, ipa, meaning, note


def extract_rows_from_pdf(pdf_path: Path) -> list[tuple[int, str]]:
    doc = fitz.open(pdf_path)
    print(f"[pdf] Opened {pdf_path.name}: {len(doc)} pages")

    numbered_rows: list[tuple[int, str]] = []
    for p_idx, page in enumerate(doc):
        tabs = page.find_tables()
        if not tabs.tables:
            continue
        for tab in tabs.tables:
            for row in tab.extract():
                if not row or len(row) < 2:
                    continue
                stt_cell = (row[0] or "").strip()
                content_cell = " ".join((c or "") for c in row[1:]).strip()
                content_cell = re.sub(r"\s+", " ", content_cell).strip()
                if p_idx == 0 and (stt_cell.upper() == "STT" or "Từ vựng" in content_cell):
                    continue
                if stt_cell.isdigit():
                    numbered_rows.append((int(stt_cell), content_cell))
                elif content_cell and numbered_rows:
                    prev_stt, prev_txt = numbered_rows[-1]
                    numbered_rows[-1] = (prev_stt, f"{prev_txt} {content_cell}".strip())

    return numbered_rows


def main():
    pdf_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(DEFAULT_PDF)
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    curated = load_curated_seed()
    print(f"[seed] Loaded {len(curated)} curated TOEIC enrichment entries")

    numbered_rows = extract_rows_from_pdf(pdf_path)
    print(f"[pdf] Extracted {len(numbered_rows)} raw numbered rows (first={numbered_rows[0][0]}, last={numbered_rows[-1][0]})")

    # Convert rows into normalized entries, merging continuation rows into previous entry
    merged_entries: list[dict] = []
    skipped_empty = 0
    merged_continuations = 0
    failed_parse = []

    for stt, text in numbered_rows:
        cleaned = re.sub(r"\s+", " ", text).strip()
        if not cleaned:
            skipped_empty += 1
            continue

        parsed = parse_row_text(cleaned)
        if parsed is None:
            if merged_entries:
                prev = merged_entries[-1]
                if prev["viMeaning"]:
                    sep = "" if cleaned.startswith((",", ";", ")")) else " "
                    prev["viMeaning"] = f"{prev['viMeaning']}{sep}{cleaned}".strip()
                else:
                    prev["viMeaning"] = cleaned
                merged_continuations += 1
            else:
                failed_parse.append((stt, cleaned))
            continue

        word, pos, ipa, vi_meaning, note = parsed
        merged_entries.append(
            {
                "stt": stt,
                "word": word,
                "pos": pos,
                "ipa": ipa,
                "viMeaning": vi_meaning,
                "note": note,
            }
        )

    print(f"[parse] Merged {len(merged_entries)} entries (continuations={merged_continuations}, empty={skipped_empty}, unparsed={len(failed_parse)})")
    if failed_parse:
        print("[parse] Sample unparsed:", failed_parse[:10])

    # Deduplicate by slug id, keeping best metadata and combining meanings if needed
    by_id: dict[str, dict] = {}
    ordered_ids: list[str] = []
    duplicates = 0

    for item in merged_entries:
        wid = slug_id(item["word"])
        if not wid:
            continue
        if wid in by_id:
            duplicates += 1
            prev = by_id[wid]
            if not prev["ipa"] and item["ipa"]:
                prev["ipa"] = item["ipa"]
            if not prev["pos"] and item["pos"]:
                prev["pos"] = item["pos"]
            if item["viMeaning"] and item["viMeaning"] not in prev["viMeaning"]:
                if prev["viMeaning"]:
                    prev["viMeaning"] = f"{prev['viMeaning']}; {item['viMeaning']}"
                else:
                    prev["viMeaning"] = item["viMeaning"]
            if item["note"] and item["note"] not in prev["enDefinition"]:
                prev["enDefinition"] = f"{prev['enDefinition']} {item['note']}".strip()
            continue

        cur = curated.get(item["word"].lower(), {})
        topic = classify_topic(item["word"], item["viMeaning"], cur.get("topic"))
        by_id[wid] = {
            "id": wid,
            "word": item["word"],
            "rank": len(ordered_ids) + 1,
            "ipa": item["ipa"] or cur.get("ipa", ""),
            "ipaUk": cur.get("ipaUk", "") or item["ipa"],
            "pos": item["pos"] or cur.get("pos", ""),
            "topic": topic,
            "viMeaning": item["viMeaning"] or cur.get("viMeaning", ""),
            "enDefinition": item["note"] or cur.get("enDefinition", ""),
            "exampleEn": cur.get("exampleEn", ""),
            "exampleVi": cur.get("exampleVi", ""),
            "mnemonic": cur.get("mnemonic", ""),
            "imageQuery": cur.get("imageQuery", ""),
            "source": "pdf-v2",
        }
        ordered_ids.append(wid)

    words = [by_id[wid] for wid in ordered_ids]
    with_meaning = sum(1 for w in words if w["viMeaning"])
    with_example = sum(1 for w in words if w["viMeaning"] and w["exampleEn"])
    by_topic = {t: 0 for t in TOEIC_TOPICS}
    for w in words:
        by_topic[w["topic"]] = by_topic.get(w["topic"], 0) + 1

    payload = {
        "version": 2,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceName": pdf_path.name,
        "count": len(words),
        "withMeaningCount": with_meaning,
        "enrichedCount": with_example,
        "sources": ["Danh-sach-3000-tu-vung-TOEIC.pdf"],
        "words": words,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n[done] Wrote {len(words)} unique words (deduped={duplicates}, withMeaning={with_meaning}, withExample={with_example}) -> {OUT_JSON}")
    print("[topics]", json.dumps(by_topic, ensure_ascii=False, indent=2))
    print("[first 3]", words[:3])
    print("[last 3]", words[-3:])


if __name__ == "__main__":
    main()
