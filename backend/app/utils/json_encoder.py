from __future__ import annotations

from datetime import date, time
from decimal import Decimal
from json import JSONEncoder


class CustomJSONEncoder(JSONEncoder):
    """
    JSONEncoder customizado para tratar Decimal, date e time.

    Converte:
    - Decimal → float (preserva precisão do banco sem quebrar JSON)
    - date → ISO format string (YYYY-MM-DD)
    - time → HH:MM:SS string
    """

    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        if isinstance(obj, date):
            return obj.isoformat()
        if isinstance(obj, time):
            return obj.strftime("%H:%M:%S")
        return super().default(obj)
