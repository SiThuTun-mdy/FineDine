"""Builds the onboarding template and the Burmese tea shop example.

Run from the repository root:  pip install openpyxl && python3 scripts/onboarding/build_workbooks.py
The tests check that both files still match what the application accepts.
"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

SHEETS = {
    "Restaurant": ["name", "email", "phone", "address", "description", "tax_percent", "default_language", "logo_file"],
    "Categories": ["name", "name_my", "sort_order", "active"],
    "MenuItems": ["category", "name", "name_my", "price", "description", "description_my", "available",
                  "sort_order", "image_file"],
    "Tables": ["table_number", "name", "capacity", "active"],
    "Staff": ["email", "full_name", "role", "phone"],
}
CHOICES = {"default_language": "en,my", "active": "yes,no", "available": "yes,no",
           "role": "owner,manager,cashier,waiter,kitchen"}
WIDTHS = {"description": 44, "description_my": 44, "address": 40, "email": 30, "name": 28, "name_my": 28}
TEXT_COLUMNS = {"phone"}  # keep leading zeros and plus signs

INSTRUCTIONS = [
    ("Restaurant onboarding workbook, version 1", ""),
    ("", ""),
    ("How to fill it in", "Keep the sheet names and the column headings. * marks a required column."),
    ("Restaurant", "One row. name*, email*. tax_percent 0 to 100. default_language en or my. logo_file is optional."),
    ("Categories", "name* (up to 50 characters), name_my (Burmese), sort_order, active yes or no."),
    ("MenuItems", "category* must match a category name. name*, price* in kyat (above 0, up to 100,000)."),
    ("", "name_my and description_my are the Burmese text. available yes or no. image_file is optional."),
    ("Tables", "table_number* (printed in the QR code and cannot be changed later), name, capacity, active."),
    ("Staff", "email*, full_name*, role* (owner, manager, cashier, waiter, kitchen), phone. At least one owner."),
    ("", ""),
    ("Burmese names", "Required for every category and dish when default_language is my."),
    ("Pictures", "Type the file name (JPEG, PNG or WebP, up to 2 MB) and select the files when uploading."),
    ("Formulas", "Not accepted. Paste values only."),
    ("Updating", "To change an existing restaurant, download its current file from the upload page and edit that."),
    ("Passwords", "Never put a password in this file. Each person sets their own from the invitation email."),
]


def build(path, records):
    book = Workbook()
    notes = book.active
    notes.title = "Instructions"
    for row in INSTRUCTIONS:
        notes.append(row)
    notes.column_dimensions["A"].width = 20
    notes.column_dimensions["B"].width = 100
    notes["A1"].font = Font(bold=True, size=14)

    for name, columns in SHEETS.items():
        sheet = book.create_sheet(name)
        sheet.append(columns)
        sheet.freeze_panes = "A2"
        for index, column in enumerate(columns, start=1):
            letter = sheet.cell(row=1, column=index).column_letter
            header = sheet.cell(row=1, column=index)
            header.font = Font(bold=True)
            header.fill = PatternFill("solid", fgColor="FFF2CC")
            sheet.column_dimensions[letter].width = WIDTHS.get(column, 16)
            if column in CHOICES:
                rule = DataValidation(type="list", formula1=f'"{CHOICES[column]}"', allow_blank=True)
                rule.showErrorMessage = True
                sheet.add_data_validation(rule)
                rule.add(f"{letter}2:{letter}600")
            if column in TEXT_COLUMNS:
                for row in range(2, 101):
                    sheet.cell(row=row, column=index).number_format = "@"
        for r, record in enumerate(records.get(name, []), start=2):
            for index, column in enumerate(columns, start=1):
                value = record.get(column)
                if value not in (None, ""):
                    cell = sheet.cell(row=r, column=index, value=value)
                    cell.alignment = Alignment(vertical="top", wrap_text=column.startswith("description"))
    book.save(path)


def rows(columns, values):
    return [dict(zip(columns, value)) for value in values]


CATEGORIES = [
    ("Tea & Coffee", "လက်ဖက်ရည်နှင့် ကော်ဖီ"),
    ("Breakfast", "မနက်စာ"),
    ("Noodles", "ခေါက်ဆွဲနှင့် မုန့်ဟင်းခါး"),
    ("Rice", "ထမင်း"),
    ("Snacks", "မုန့်နှင့် အကြော်"),
    ("Salads", "အသုပ်"),
    ("Cold Drinks", "အအေး"),
]

# category, English, Burmese, kyat, English description, Burmese description
DISHES = [
    ("Tea & Coffee", "Milk Tea (Sweet)", "ချိုစိမ့် လက်ဖက်ရည်", 1500, "Strong black tea with extra condensed milk.", "နို့ဆီများများဖြင့် ချိုစိမ့်သော လက်ဖက်ရည်။"),
    ("Tea & Coffee", "Milk Tea (Less Sweet)", "ကျဆိမ့် လက်ဖက်ရည်", 1500, "Rich tea with a gentle sweetness.", "အချိုလျှော့ထားသော ကျဆိမ့်။"),
    ("Tea & Coffee", "Milk Tea (Strong)", "ပေါ့ကျ လက်ဖက်ရည်", 1500, "Extra strong brew.", "လက်ဖက်ရည် အရသာ ပြင်းပြင်း။"),
    ("Tea & Coffee", "Plain Green Tea", "ရေနွေးကြမ်း", 300, "A pot of green tea.", "ရေနွေးကြမ်း တစ်အိုး။"),
    ("Tea & Coffee", "Milk Coffee", "နို့ကော်ဖီ", 1800, "Coffee with condensed milk.", "နို့ဆီကော်ဖီ။"),
    ("Breakfast", "Palata with Sugar", "သကြား ပလာတာ", 1200, "Crisp flatbread with sugar.", "ကြွပ်ရွသော ပလာတာကို သကြားဖြင့်။"),
    ("Breakfast", "Egg Palata", "ကြက်ဥ ပလာတာ", 2000, "Flatbread folded with egg.", "ကြက်ဥထည့် ပလာတာ။"),
    ("Breakfast", "Nan Bya with Peas", "ပဲပြုတ် နံပြား", 1800, "Tandoor bread with boiled peas.", "ပဲပြုတ်နှင့် နံပြား။"),
    ("Breakfast", "E Kya Kway", "အီကြာကွေး", 500, "Fried dough stick.", "အီကြာကွေး တစ်ချောင်း။"),
    ("Breakfast", "Steamed Sticky Rice", "ကောက်ညှင်းပေါင်း", 1200, "With coconut and sesame.", "အုန်းသီး၊ နှမ်းဖြင့်။"),
    ("Noodles", "Mohinga", "မုန့်ဟင်းခါး", 2500, "Rice noodles in fish broth.", "ငါးဟင်းရည်ဖြင့် မုန့်ဟင်းခါး။"),
    ("Noodles", "Coconut Chicken Noodles", "အုန်းနို့ခေါက်ဆွဲ", 3500, "Noodles in coconut chicken soup.", "ကြက်သား အုန်းနို့ဟင်းရည်ဖြင့်။"),
    ("Noodles", "Shan Noodles", "ရှမ်းခေါက်ဆွဲ", 3000, "Rice noodles with chicken and tomato.", "ကြက်သားနှင့် ခရမ်းချဉ်သီးဖြင့်။"),
    ("Noodles", "Kyay Oh", "ကြေးအိုး", 5500, "Noodle soup with pork and egg.", "ဝက်သားနှင့် ကြက်ဥ ကြေးအိုး။"),
    ("Noodles", "Fried Noodles", "ခေါက်ဆွဲကြော်", 3500, "Wok-fried noodles with vegetables.", "ဟင်းသီးဟင်းရွက်ဖြင့် ကြော်ထားသည်။"),
    ("Rice", "Fried Rice with Egg", "ကြက်ဥ ထမင်းကြော်", 3000, "Fried rice with peas and egg.", "ပဲနှင့် ကြက်ဥ ထမင်းကြော်။"),
    ("Rice", "Chicken Fried Rice", "ကြက်သား ထမင်းကြော်", 4500, "Fried rice with chicken.", "ကြက်သားထည့် ထမင်းကြော်။"),
    ("Rice", "Danbauk", "ဒန်ပေါက်", 6500, "Spiced rice with chicken.", "ကြက်သား ဒန်ပေါက်။"),
    ("Snacks", "Samosa (3 pieces)", "စမူဆာ (၃ ခု)", 1200, "Crisp pastry with potato filling.", "အာလူးအစာသွပ် စမူဆာ။"),
    ("Snacks", "Spring Rolls (3 pieces)", "ကော်ပြန့်ကြော် (၃ ခု)", 1200, "Fried vegetable rolls.", "ဟင်းသီးဟင်းရွက် ကော်ပြန့်ကြော်။"),
    ("Snacks", "Pork Buns", "ဝက်သား ပေါက်စီ", 1500, "Steamed bun with pork.", "ဝက်သားအစာသွပ် ပေါက်စီ။"),
    ("Snacks", "Gourd Fritters", "ဘူးသီးကြော်", 1500, "Crisp fried gourd.", "ကြွပ်ရွသော ဘူးသီးကြော်။"),
    ("Salads", "Tea Leaf Salad", "လက်ဖက်သုပ်", 2500, "Fermented tea leaves with beans and seeds.", "ပဲကြော်၊ နှမ်းတို့ဖြင့် လက်ဖက်သုပ်။"),
    ("Salads", "Ginger Salad", "ဂျင်းသုပ်", 2000, "Pickled ginger with crisp beans.", "ဂျင်းချဉ်နှင့် ပဲကြော်။"),
    ("Salads", "Tomato Salad", "ခရမ်းချဉ်သီးသုပ်", 2000, "Tomato, peanut and sesame.", "မြေပဲ၊ နှမ်းဖြင့်။"),
    ("Cold Drinks", "Iced Milk Tea", "လက်ဖက်ရည်အေး", 2000, "Milk tea over ice.", "ရေခဲဖြင့် လက်ဖက်ရည်။"),
    ("Cold Drinks", "Lime Juice", "သံပုရာရည်", 1500, "Fresh lime, sweet or salted.", "လတ်ဆတ်သော သံပုရာရည်။"),
    ("Cold Drinks", "Faluda", "ဖာလူဒါ", 3500, "Rose milk with jelly and ice cream.", "ကျောက်ကျောနှင့် ရေခဲမုန့်ဖြင့်။"),
    ("Cold Drinks", "Drinking Water", "ရေသန့်", 600, "Bottled water.", "ရေသန့်ဘူး။"),
]

# All names, numbers and addresses are made up; example.com can never receive mail.
TEA_SHOP = {
    "Restaurant": rows(SHEETS["Restaurant"], [(
        "Golden Teacup Sample Tea House", "hello@teashop.example.com", "+95 9 000 000 000",
        "No. 1, Example Road, Sample Township, Yangon",
        "A made-up Burmese tea shop used to try out the upload.", 5, "my", "")]),
    "Categories": rows(SHEETS["Categories"], [(en, my, i, "yes") for i, (en, my) in enumerate(CATEGORIES, 1)]),
    "MenuItems": rows(SHEETS["MenuItems"], [
        (category, en, my, price, description, description_my, "yes", i, "")
        for i, (category, en, my, price, description, description_my) in enumerate(DISHES, 1)]),
    "Tables": rows(SHEETS["Tables"], [
        (n, f"Window {n}" if n <= 4 else f"Inside {n}" if n <= 10 else f"Pavement {n}",
         2 if n <= 4 else 4 if n <= 10 else 6, "yes") for n in range(1, 13)]),
    "Staff": rows(SHEETS["Staff"], [
        ("owner@teashop.example.com", "Sample Owner", "owner", "+95 9 000 000 001"),
        ("manager@teashop.example.com", "Sample Manager", "manager", "+95 9 000 000 002"),
        ("cashier@teashop.example.com", "Sample Cashier", "cashier", "+95 9 000 000 003"),
        ("waiter1@teashop.example.com", "Sample Waiter One", "waiter", "+95 9 000 000 004"),
        ("waiter2@teashop.example.com", "Sample Waiter Two", "waiter", "+95 9 000 000 005"),
        ("kitchen@teashop.example.com", "Sample Cook", "kitchen", "+95 9 000 000 006"),
    ]),
}

build("apps/web/public/templates/restaurant-onboarding-template.xlsx", {})
build("docs/samples/burmese-tea-shop-onboarding.xlsx", TEA_SHOP)
