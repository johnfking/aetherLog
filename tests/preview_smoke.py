"""Requires pip install playwright and a Chromium installation; npm run dev first."""
from playwright.sync_api import sync_playwright
import os, sys
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH", "/usr/bin/chromium"), headless=True, args=["--no-sandbox"])
    page=browser.new_page(viewport={"width":1400,"height":1000}, device_scale_factor=1)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:1420")
    page.get_by_role("heading",name="Logbook",exact=True).wait_for()
    if len(sys.argv)>1: page.screenshot(path=sys.argv[1],full_page=True)
    page.get_by_label("Callsign",exact=True).fill("W9MOCK")
    page.get_by_label("Frequency (MHz)").fill("14.250000")
    page.get_by_role("button",name="Log QSO").click()
    page.get_by_text("Contact logged",exact=True).wait_for()
    page.get_by_placeholder("Search callsign, name or notes").fill("W9MOCK")
    assert page.locator("tbody tr").count()==1
    page.get_by_role("button",name="Edit W9MOCK").click()
    page.get_by_label("Operator name").fill("Test operator")
    page.get_by_role("button",name="Save changes").click()
    page.get_by_text("Contact updated",exact=True).wait_for()
    page.reload()
    page.get_by_text("Test operator",exact=True).wait_for()
    page.get_by_role("button",name="Delete W9MOCK").click()
    page.get_by_role("button",name="Delete contact").click()
    page.get_by_text("Contact deleted",exact=True).wait_for()
    page.get_by_role("button",name="Statistics",exact=True).click()
    page.get_by_role("heading",name="Contacts by mode").wait_for()
    page.get_by_role("button",name="Radio setup").click()
    page.get_by_role("heading",name="AetherSDR TCI").wait_for()
    assert not errors,errors
    print("PASS: preview CRUD, search, reload persistence, statistics and navigation")
    browser.close()
