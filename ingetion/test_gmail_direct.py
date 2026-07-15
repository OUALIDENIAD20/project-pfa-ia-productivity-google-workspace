from services.google_auth_service import get_gmail_service

gmail = get_gmail_service()

result = gmail.users().messages().list(
    userId="me",
    maxResults=5
).execute()

print("GMAIL DIRECT OK")
print(result)