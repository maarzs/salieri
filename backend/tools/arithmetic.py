"""Small deterministic arithmetic and physical unit conversions."""
import ast
import math
import operator
import re

_OPERATORS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
              ast.Div: operator.truediv}
_UNITS = {}
for family, factor, aliases in [
    ("distance", 1, "m meter meters metre metres"), ("distance", 1000, "km kilometer kilometers kilometre kilometres"),
    ("distance", .01, "cm centimeter centimeters"), ("distance", .001, "mm millimeter millimeters"),
    ("distance", 1609.344, "mi mile miles"), ("distance", .3048, "ft feet foot"),
    ("distance", .0254, "in inch inches"), ("mass", 1, "kg kilogram kilograms"),
    ("mass", .001, "g gram grams"), ("mass", .45359237, "lb lbs pound pounds"),
    ("mass", .028349523125, "oz ounce ounces"), ("time", 1, "s seconds second"),
    ("time", 60, "min minute minutes"), ("time", 3600, "h hour hours"),
    ("time", 86400, "d day days"), ("temperature", 1, "c celsius"),
    ("temperature", 1.8, "f fahrenheit"), ("temperature", 1, "k kelvin")
]:
    for alias in aliases.split():
        _UNITS[alias] = family, factor, aliases.split()[0]


def _value(node):
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _OPERATORS:
        return _OPERATORS[type(node.op)](_value(node.left), _value(node.right))
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        return _value(node.operand) * (-1 if isinstance(node.op, ast.USub) else 1)
    raise ValueError()


def calculate(cmd):
    if len(cmd) > 200:
        return None
    value = re.sub(r"^(?:calculate|convert|what is|what's|how much is|compute) ", "", cmd)
    value = re.sub(r"(?<=\d),(?=\d{3}(?:\D|$))", "", value)
    conversion = re.fullmatch(r"(-?\d+(?:\.\d+)?)\s*(?:degrees? |°)?([a-z]+) (?:to|in) (?:degrees? |°)?([a-z]+)", value)
    if conversion:
        source, target = (_UNITS.get(k) for k in conversion.groups()[1:])
        if not source or not target:
            return None
        if source[0] != target[0]:
            return "Those units measure different quantities."
        offset = {"f": 32, "k": 273.15}
        number = float(conversion[1])
        if source[0] == "temperature":
            number = (number - offset.get(source[2], 0))/source[1]*target[1] + offset.get(target[2], 0)
        else:
            number = number*source[1]/target[1]
        return f"{number:,.10g} {conversion[3]}"
    value = re.sub(r"\s*(?:%|percent) of ", " / 100 * ", value)
    value = value.replace("×", "*").replace("÷", "/").replace(" plus ", "+").replace(" minus ", "-")
    value = value.replace(" times ", "*").replace(" divided by ", "/")
    if not re.fullmatch(r"[\d .()+*/-]+", value) or not re.search(r"\d\s*[+*/-]", value):
        return None
    if re.fullmatch(r"\d{4}-\d{1,2}-\d{1,2}", value):
        return None
    try:
        result = _value(ast.parse(value, mode="eval").body)
        if not math.isfinite(result):
            raise ValueError()
        return f"{result:,.12g}"
    except ZeroDivisionError:
        return "Division by zero is undefined."
    except (ValueError, OverflowError, SyntaxError):
        return "Try an expression like (25 + 5) / 2."
