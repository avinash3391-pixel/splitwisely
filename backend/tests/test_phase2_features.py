"""
Splitwisely Phase 2 API Tests
Tests: Analytics, Friends, Expense Detail/Edit, Reminders
"""
import pytest
import requests
import os
from datetime import datetime

# Read backend URL from frontend .env file
def get_backend_url():
    try:
        with open('/app/frontend/.env', 'r') as f:
            for line in f:
                if line.startswith('EXPO_PUBLIC_BACKEND_URL='):
                    return line.split('=', 1)[1].strip()
    except:
        pass
    return ''

BASE_URL = (os.getenv('SPLITWISELY_TEST_URL') or get_backend_url()).rstrip('/')

@pytest.fixture
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session

@pytest.fixture
def test_user(api_client):
    """Create a test user and return credentials"""
    import uuid
    unique_id = uuid.uuid4().hex[:12]
    email = f"TEST_phase2_{unique_id}@example.com"
    password = "test123456"
    name = f"Phase2 User {unique_id}"
    
    response = api_client.post(f"{BASE_URL}/api/auth/signup", json={
        "email": email,
        "password": password,
        "name": name
    })
    assert response.status_code == 200, f"Signup failed: {response.text}"
    data = response.json()
    
    return {
        "email": email,
        "password": password,
        "name": name,
        "user_id": data["user_id"],
        "token": data["token"]
    }

@pytest.fixture
def auth_headers(test_user):
    """Return auth headers with token"""
    return {"Authorization": f"Bearer {test_user['token']}"}

@pytest.fixture
def test_group_with_expense(api_client, auth_headers, test_user):
    """Create a test group with an expense"""
    timestamp = int(datetime.now().timestamp())
    
    # Create group
    group_response = api_client.post(
        f"{BASE_URL}/api/groups",
        json={
            "name": f"TEST_Phase2Group_{timestamp}",
            "member_emails": [f"TEST_friend_{timestamp}@example.com"]
        },
        headers=auth_headers
    )
    assert group_response.status_code == 200
    group = group_response.json()
    
    # Create expense
    expense_response = api_client.post(
        f"{BASE_URL}/api/expenses",
        json={
            "group_id": group["group_id"],
            "description": "TEST_Phase2Expense",
            "amount": 100.00,
            "currency": "USD",
            "category": "Food & Drink",
            "paid_by": test_user["user_id"],
            "split_type": "equal",
            "splits": [],
            "notes": "Test expense for Phase 2"
        },
        headers=auth_headers
    )
    assert expense_response.status_code == 200
    expense = expense_response.json()
    
    return {
        "group": group,
        "expense": expense
    }

# ─── ANALYTICS TESTS ──────────────────────────────────────

class TestAnalytics:
    """Analytics endpoint tests"""
    
    def test_get_spending_analytics_default(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/analytics/spending with default 30 days"""
        response = api_client.get(
            f"{BASE_URL}/api/analytics/spending",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify response structure
        assert "total_spent" in data
        assert "by_category" in data
        assert "by_month" in data
        assert "by_group" in data
        assert "expense_count" in data
        assert "top_category" in data
        
        assert isinstance(data["by_category"], list)
        assert isinstance(data["by_month"], list)
        assert isinstance(data["by_group"], list)
        assert isinstance(data["total_spent"], (int, float))
        
        print(f"✓ Analytics (30d): ${data['total_spent']}, {data['expense_count']} expenses, top: {data['top_category']}")
    
    def test_get_spending_analytics_7_days(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/analytics/spending?days=7"""
        response = api_client.get(
            f"{BASE_URL}/api/analytics/spending?days=7",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert "total_spent" in data
        assert data["expense_count"] >= 0
        print(f"✓ Analytics (7d): ${data['total_spent']}, {data['expense_count']} expenses")
    
    def test_get_spending_analytics_1_year(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/analytics/spending?days=365"""
        response = api_client.get(
            f"{BASE_URL}/api/analytics/spending?days=365",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert "total_spent" in data
        print(f"✓ Analytics (1y): ${data['total_spent']}, {data['expense_count']} expenses")
    
    def test_analytics_category_breakdown(self, api_client, auth_headers, test_group_with_expense):
        """Test analytics returns category breakdown correctly"""
        response = api_client.get(
            f"{BASE_URL}/api/analytics/spending?days=30",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        if len(data["by_category"]) > 0:
            cat = data["by_category"][0]
            assert "category" in cat
            assert "amount" in cat
            assert isinstance(cat["amount"], (int, float))
            print(f"✓ Category breakdown: {cat['category']} = ${cat['amount']}")

# ─── FRIENDS TESTS ────────────────────────────────────────

class TestFriends:
    """Friends endpoint tests"""
    
    def test_get_friends_list(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/friends returns friends from groups"""
        response = api_client.get(
            f"{BASE_URL}/api/friends",
            headers=auth_headers
        )
        assert response.status_code == 200
        friends = response.json()
        
        assert isinstance(friends, list)
        # Should have at least 1 friend from the test group
        assert len(friends) >= 1
        
        if len(friends) > 0:
            friend = friends[0]
            assert "user_id" in friend
            assert "name" in friend
            assert "email" in friend
            assert "balance" in friend
            assert "shared_groups" in friend
            assert isinstance(friend["shared_groups"], list)
            print(f"✓ Friends list: {len(friends)} friends, first: {friend['name']}, balance: ${friend['balance']}")
    
    def test_friends_balance_calculation(self, api_client, auth_headers, test_group_with_expense):
        """Test friends list includes correct balance calculation"""
        response = api_client.get(
            f"{BASE_URL}/api/friends",
            headers=auth_headers
        )
        assert response.status_code == 200
        friends = response.json()
        
        for friend in friends:
            assert isinstance(friend["balance"], (int, float))
            # Balance should be a valid number
            assert friend["balance"] is not None
        
        print(f"✓ Friends balances calculated for {len(friends)} friends")
    
    def test_friends_shared_groups(self, api_client, auth_headers, test_group_with_expense):
        """Test friends list includes shared groups"""
        response = api_client.get(
            f"{BASE_URL}/api/friends",
            headers=auth_headers
        )
        assert response.status_code == 200
        friends = response.json()
        
        if len(friends) > 0:
            friend = friends[0]
            assert len(friend["shared_groups"]) > 0
            print(f"✓ Friend {friend['name']} shares {len(friend['shared_groups'])} groups")

# ─── EXPENSE DETAIL/EDIT TESTS ────────────────────────────

class TestExpenseDetail:
    """Expense detail and edit endpoint tests"""
    
    def test_get_expense_detail(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/expenses/{id} returns full expense detail"""
        expense_id = test_group_with_expense["expense"]["expense_id"]
        
        response = api_client.get(
            f"{BASE_URL}/api/expenses/{expense_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify all required fields
        assert data["expense_id"] == expense_id
        assert "group_id" in data
        assert "group_name" in data
        assert "description" in data
        assert "amount" in data
        assert "currency" in data
        assert "category" in data
        assert "paid_by" in data
        assert "paid_by_name" in data
        assert "split_type" in data
        assert "splits" in data
        assert "notes" in data
        assert "created_at" in data
        
        # Verify splits have names
        if len(data["splits"]) > 0:
            split = data["splits"][0]
            assert "name" in split
            assert "user_id" in split
            assert "amount" in split
        
        print(f"✓ Expense detail: {data['description']}, ${data['amount']}, paid by {data['paid_by_name']}, group: {data['group_name']}")
    
    def test_get_expense_detail_not_found(self, api_client, auth_headers):
        """Test GET /api/expenses/{id} with invalid ID returns 404"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/invalid_id_12345",
            headers=auth_headers
        )
        assert response.status_code == 404
        print("✓ Invalid expense ID returns 404")
    
    def test_update_expense_description(self, api_client, auth_headers, test_group_with_expense):
        """Test PUT /api/expenses/{id} updates description"""
        expense_id = test_group_with_expense["expense"]["expense_id"]
        new_description = "TEST_Updated Description"
        
        response = api_client.put(
            f"{BASE_URL}/api/expenses/{expense_id}",
            json={"description": new_description},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["description"] == new_description
        
        # Verify persistence with GET
        get_response = api_client.get(
            f"{BASE_URL}/api/expenses/{expense_id}",
            headers=auth_headers
        )
        assert get_response.status_code == 200
        assert get_response.json()["description"] == new_description
        
        print(f"✓ Expense description updated to: {new_description}")
    
    def test_update_expense_amount(self, api_client, auth_headers, test_group_with_expense):
        """Test PUT /api/expenses/{id} updates amount and recalculates splits"""
        expense_id = test_group_with_expense["expense"]["expense_id"]
        new_amount = 150.00
        
        response = api_client.put(
            f"{BASE_URL}/api/expenses/{expense_id}",
            json={"amount": new_amount},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["amount"] == new_amount
        
        # Verify splits were recalculated
        total_splits = sum(split["amount"] for split in data["splits"])
        assert abs(total_splits - new_amount) < 0.01  # Allow for rounding
        
        print(f"✓ Expense amount updated to ${new_amount}, splits recalculated")
    
    def test_update_expense_notes(self, api_client, auth_headers, test_group_with_expense):
        """Test PUT /api/expenses/{id} updates notes"""
        expense_id = test_group_with_expense["expense"]["expense_id"]
        new_notes = "TEST_Updated notes for expense"
        
        response = api_client.put(
            f"{BASE_URL}/api/expenses/{expense_id}",
            json={"notes": new_notes},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["notes"] == new_notes
        
        print(f"✓ Expense notes updated")
    
    def test_update_expense_multiple_fields(self, api_client, auth_headers, test_group_with_expense):
        """Test PUT /api/expenses/{id} updates multiple fields at once"""
        expense_id = test_group_with_expense["expense"]["expense_id"]
        
        response = api_client.put(
            f"{BASE_URL}/api/expenses/{expense_id}",
            json={
                "description": "TEST_Multi Update",
                "amount": 200.00,
                "notes": "Updated all fields"
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["description"] == "TEST_Multi Update"
        assert data["amount"] == 200.00
        assert data["notes"] == "Updated all fields"
        
        print(f"✓ Multiple expense fields updated successfully")

# ─── REMINDERS TESTS ──────────────────────────────────────

class TestReminders:
    """Payment reminder tests"""
    
    def test_create_reminder(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test POST /api/reminders creates a reminder"""
        group = test_group_with_expense["group"]
        # Get a member to remind (not the current user)
        to_user = next((m for m in group["members"] if m["user_id"] != test_user["user_id"]), group["members"][0])
        
        response = api_client.post(
            f"{BASE_URL}/api/reminders",
            json={
                "to_user_id": to_user["user_id"],
                "group_id": group["group_id"],
                "amount": 50.00
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "reminder_id" in data
        assert data["to_user"] == to_user["user_id"]
        assert data["group_id"] == group["group_id"]
        assert data["amount"] == 50.00
        assert data["status"] == "in_app_created"
        assert "created_at" in data
        
        print(f"✓ Reminder created: ${data['amount']} to {data['to_name']}")
    
    def test_get_reminders(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/reminders returns user's reminders"""
        # First create a reminder
        group = test_group_with_expense["group"]
        to_user = next(m for m in group["members"] if m["user_id"] != group["created_by"])
        
        create_response = api_client.post(
            f"{BASE_URL}/api/reminders",
            json={
                "to_user_id": to_user["user_id"],
                "group_id": group["group_id"],
                "amount": 25.00
            },
            headers=auth_headers
        )
        assert create_response.status_code == 200
        
        # Get reminders
        response = api_client.get(
            f"{BASE_URL}/api/reminders",
            headers=auth_headers
        )
        assert response.status_code == 200
        reminders = response.json()
        
        assert isinstance(reminders, list)
        assert len(reminders) > 0
        
        reminder = reminders[0]
        assert "reminder_id" in reminder
        assert "from_user" in reminder
        assert "to_user" in reminder
        assert "amount" in reminder
        assert "status" in reminder
        
        print(f"✓ Retrieved {len(reminders)} reminders")
    
    def test_reminder_creates_activity(self, api_client, auth_headers, test_group_with_expense):
        """Test reminder creation adds activity to group"""
        group = test_group_with_expense["group"]
        to_user = next(m for m in group["members"] if m["user_id"] != group["created_by"])
        
        # Create reminder
        api_client.post(
            f"{BASE_URL}/api/reminders",
            json={
                "to_user_id": to_user["user_id"],
                "group_id": group["group_id"],
                "amount": 30.00
            },
            headers=auth_headers
        )
        
        # Check activities
        activities_response = api_client.get(
            f"{BASE_URL}/api/activities?group_id={group['group_id']}",
            headers=auth_headers
        )
        assert activities_response.status_code == 200
        activities = activities_response.json()
        
        # Should have reminder_sent activity
        reminder_activities = [a for a in activities if a["type"] == "reminder_sent"]
        assert len(reminder_activities) > 0
        
        print(f"✓ Reminder created activity in group")
