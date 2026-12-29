from datetime import datetime
from zoneinfo import ZoneInfo

EASTERN = ZoneInfo('America/New_York')
PACIFIC = ZoneInfo('America/Los_Angeles')

RIDES = {
    'florida-to-alaska': {
        'start_date': datetime(year=2022, month=6, day=1, tzinfo=EASTERN),
        'end_date': datetime(year=2022, month=10, day=3, tzinfo=EASTERN),
    },
    'seattle-washington-cascades': {
        'start_date': datetime(year=2025, month=11, day=23, hour=5, tzinfo=PACIFIC),
        'end_date': datetime(year=2025, month=12, day=3, tzinfo=PACIFIC),
    },
    'san-francisco-portland': {
        'start_date': datetime(year=2024, month=11, day=23, hour=17, tzinfo=PACIFIC),
        'end_date': datetime(year=2024, month=12, day=3, tzinfo=PACIFIC),
    },
    'santa-cruz-big-basin': {
        'start_date': datetime(year=2024, month=2, day=24, tzinfo=PACIFIC),
        'end_date': datetime(year=2024, month=2, day=25, tzinfo=PACIFIC),
    },
    'san-jose-to-los-angeles': {
        'start_date': datetime(year=2023, month=11, day=18, tzinfo=PACIFIC),
        'end_date': datetime(year=2023, month=11, day=26, tzinfo=PACIFIC),
    },
    'san-jose-labor-day-2023': {
        'start_date': datetime(year=2023, month=9, day=1, tzinfo=PACIFIC),
        'end_date': datetime(year=2023, month=9, day=4, tzinfo=PACIFIC),
    },
    'san-jose-yosemite': {
        'start_date': datetime(year=2023, month=6, day=9, tzinfo=PACIFIC),
        'end_date': datetime(year=2023, month=6, day=13, tzinfo=PACIFIC),
    },
    'san-jose-big-sur': {
        'start_date': datetime(year=2021, month=11, day=24, tzinfo=PACIFIC),
        'end_date': datetime(year=2021, month=11, day=29, tzinfo=PACIFIC),
    },
    'san-jose-mt-tam': {
        'start_date': datetime(year=2021, month=10, day=9, tzinfo=PACIFIC),
        'end_date': datetime(year=2021, month=10, day=10, tzinfo=PACIFIC),
    },
    'rochester-niagara-falls': {
        'start_date': datetime(year=2021, month=5, day=11, tzinfo=EASTERN),
        'end_date': datetime(year=2021, month=5, day=12, tzinfo=EASTERN),
    },
    'rochester-letchworth': {
        'start_date': datetime(year=2020, month=9, day=5, tzinfo=EASTERN),
        'end_date': datetime(year=2020, month=9, day=6, tzinfo=EASTERN),
    },
    'tri-state-loop': {
        'start_date': datetime(year=2020, month=8, day=7, tzinfo=EASTERN),
        'end_date': datetime(year=2020, month=8, day=9, tzinfo=EASTERN),
    },
    'north-bellmore-orient-point': {
        'start_date': datetime(year=2018, month=8, day=18, tzinfo=EASTERN),
        'end_date': datetime(year=2018, month=8, day=19, tzinfo=EASTERN),
    },
}
