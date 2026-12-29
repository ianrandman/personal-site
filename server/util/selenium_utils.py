import os
import platform

from seleniumwire import webdriver

options = webdriver.ChromeOptions()
options.add_argument("--headless=new")
options.add_argument("disable-infobars")
options.add_argument("--disable-extensions")
options.add_argument("--disable-gpu")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--no-sandbox")


def get_driver():
    """Make a new Chrome driver"""
    try:
        return webdriver.Chrome(options=options)
    except TypeError:
        # Selenium 3 fallback
        if platform.system() == "Windows":
            driver_path = os.path.join(os.path.dirname(__file__), "..", "chromedriver.exe")
            return webdriver.Chrome(executable_path=driver_path, chrome_options=options)
        return webdriver.Chrome(chrome_options=options)
