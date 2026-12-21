"""
Splitwisely API Backend Tests
Tests: Auth, Groups, Expenses, Settlements, Activities, Balance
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
    email = f"TEST_user_{unique_id}@example.com"
    password = "test123456"
    name = f"Test User {unique_id}"
    
    response = api_client.post(f"{BASE_URL}/api/auth/signup", json={
        "email": email,
        "password": password,
        "name": name
    })
    if response.status_code != 200:
        print(f"Signup failed: {response.status_code} - {response.text}")
    assert response.status_code == 200, f"Signup failed: {response.text}"
    data = response.json()
    assert "token" in data
    assert "user_id" in data
    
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
def test_group(api_client, auth_headers):
    """Create a test group"""
    timestamp = int(datetime.now().timestamp())
    response = api_client.post(
        f"{BASE_URL}/api/groups",
        json={
            "name": f"TEST_Group_{timestamp}",
            "member_emails": []
        },
        headers=auth_headers
    )
    assert response.status_code == 200
    data = response.json()
    assert "group_id" in data
    return data

# ─── AUTH TESTS ───────────────────────────────────────────

class TestAuth:
    """Authentication endpoint tests"""
    
    def test_signup_success(self, api_client):
        """Test user signup with valid data"""
        timestamp = int(datetime.now().timestamp())
        response = api_client.post(f"{BASE_URL}/api/auth/signup", json={
            "email": f"TEST_signup_{timestamp}@example.com",
            "password": "password123",
            "name": "Signup Test User"
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert "user_id" in data
        assert "email" in data
        assert data["email"] == f"test_signup_{timestamp}@example.com"
        print(f"✓ Signup successful: {data['email']}")
    
    def test_signup_duplicate_email(self, api_client, test_user):
        """Test signup with existing email fails"""
        response = api_client.post(f"{BASE_URL}/api/auth/signup", json={
            "email": test_user["email"],
            "password": "newpassword",
            "name": "Duplicate User"
        })
        assert response.status_code == 409
        assert "already registered" in response.json()["detail"]
        print("✓ Duplicate email rejected")
    
    def test_login_success(self, api_client, test_user):
        """Test login with valid credentials"""
        response = api_client.post(f"{BASE_URL}/api/auth/login", json={
            "email": test_user["email"],
            "password": test_user["password"]
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert data["user_id"] == test_user["user_id"]
        print(f"✓ Login successful: {data['email']}")
    
    def test_login_invalid_credentials(self, api_client, test_user):
        """Test login with wrong password fails"""
        response = api_client.post(f"{BASE_URL}/api/auth/login", json={
            "email": test_user["email"],
            "password": "wrongpassword"
        })
        assert response.status_code == 401
        print("✓ Invalid credentials rejected")
    
    def test_get_me_authenticated(self, api_client, test_user, auth_headers):
        """Test GET /api/auth/me with valid token"""
        response = api_client.get(f"{BASE_URL}/api/auth/me", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["user_id"] == test_user["user_id"]
        assert data["email"] == test_user["email"].lower()  # Backend lowercases emails
        assert "password_hash" not in data
        print(f"✓ GET /api/auth/me successful: {data['email']}")
    
    def test_get_me_unauthenticated(self, api_client):
        """Test GET /api/auth/me without token fails"""
        response = api_client.get(f"{BASE_URL}/api/auth/me")
        assert response.status_code == 401
        print("✓ Unauthenticated request rejected")
    
    def test_logout(self, api_client, test_user, auth_headers):
        """Test logout endpoint"""
        response = api_client.post(f"{BASE_URL}/api/auth/logout", json={}, headers=auth_headers)
        assert response.status_code == 200
        print("✓ Logout successful")

# ─── GROUP TESTS ──────────────────────────────────────────

class TestGroups:
    """Group CRUD tests"""
    
    def test_create_group_and_verify(self, api_client, auth_headers):
        """Test creating a group and verify persistence"""
        timestamp = int(datetime.now().timestamp())
        group_name = f"TEST_Trip_{timestamp}"
        
        # Create group
        create_response = api_client.post(
            f"{BASE_URL}/api/groups",
            json={"name": group_name, "member_emails": []},
            headers=auth_headers
        )
        assert create_response.status_code == 200
        created_group = create_response.json()
        assert created_group["name"] == group_name
        assert "group_id" in created_group
        assert len(created_group["members"]) == 1
        group_id = created_group["group_id"]
        
        # Verify persistence with GET
        get_response = api_client.get(f"{BASE_URL}/api/groups/{group_id}", headers=auth_headers)
        assert get_response.status_code == 200
        fetched_group = get_response.json()
        assert fetched_group["group_id"] == group_id
        assert fetched_group["name"] == group_name
        print(f"✓ Group created and verified: {group_name}")
    
    def test_create_group_with_members(self, api_client, auth_headers):
        """Test creating group with member emails"""
        timestamp = int(datetime.now().timestamp())
        response = api_client.post(
            f"{BASE_URL}/api/groups",
            json={
                "name": f"TEST_WithMembers_{timestamp}",
                "member_emails": [f"TEST_member1_{timestamp}@example.com", f"TEST_member2_{timestamp}@example.com"]
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert len(data["members"]) == 3  # creator + 2 members
        print(f"✓ Group with members created: {len(data['members'])} members")
    
    def test_list_groups(self, api_client, auth_headers, test_group):
        """Test listing user's groups"""
        response = api_client.get(f"{BASE_URL}/api/groups", headers=auth_headers)
        assert response.status_code == 200
        groups = response.json()
        assert isinstance(groups, list)
        assert len(groups) > 0
        assert any(g["group_id"] == test_group["group_id"] for g in groups)
        print(f"✓ Listed {len(groups)} groups")
    
    def test_get_group_balances(self, api_client, auth_headers, test_group):
        """Test getting group balances"""
        response = api_client.get(
            f"{BASE_URL}/api/groups/{test_group['group_id']}/balances",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert "balances" in data
        assert "simplified_debts" in data
        assert isinstance(data["balances"], list)
        print(f"✓ Group balances retrieved")
    
    def test_add_group_member(self, api_client, auth_headers, test_group):
        """Test adding a member to group"""
        timestamp = int(datetime.now().timestamp())
        new_member_email = f"TEST_newmember_{timestamp}@example.com"
        
        response = api_client.post(
            f"{BASE_URL}/api/groups/{test_group['group_id']}/members",
            json={"email": new_member_email},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        # Backend lowercases emails
        assert any(m["email"] == new_member_email.lower() for m in data["members"])
        print(f"✓ Member added: {new_member_email}")

# ─── EXPENSE TESTS ────────────────────────────────────────

class TestExpenses:
    """Expense CRUD tests"""
    
    def test_create_expense_equal_split(self, api_client, auth_headers, test_group, test_user):
        """Test creating expense with equal split"""
        response = api_client.post(
            f"{BASE_URL}/api/expenses",
            json={
                "group_id": test_group["group_id"],
                "description": "TEST_Dinner",
                "amount": 100.00,
                "currency": "USD",
                "category": "Food & Drink",
                "paid_by": test_user["user_id"],
                "split_type": "equal",
                "splits": []
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["description"] == "TEST_Dinner"
        assert data["amount"] == 100.00
        assert data["split_type"] == "equal"
        assert "expense_id" in data
        print(f"✓ Expense created: {data['description']} - ${data['amount']}")
    
    def test_list_expenses_and_verify(self, api_client, auth_headers, test_group, test_user):
        """Test listing expenses for a group"""
        # Create expense first
        create_response = api_client.post(
            f"{BASE_URL}/api/expenses",
            json={
                "group_id": test_group["group_id"],
                "description": "TEST_Coffee",
                "amount": 15.50,
                "currency": "USD",
                "category": "Food & Drink",
                "paid_by": test_user["user_id"],
                "split_type": "equal",
                "splits": []
            },
            headers=auth_headers
        )
        assert create_response.status_code == 200
        expense_id = create_response.json()["expense_id"]
        
        # List expenses
        list_response = api_client.get(
            f"{BASE_URL}/api/expenses?group_id={test_group['group_id']}",
            headers=auth_headers
        )
        assert list_response.status_code == 200
        expenses = list_response.json()
        assert isinstance(expenses, list)
        assert any(e["expense_id"] == expense_id for e in expenses)
        print(f"✓ Listed {len(expenses)} expenses")
    
    def test_delete_expense(self, api_client, auth_headers, test_group, test_user):
        """Test deleting an expense"""
        # Create expense
        create_response = api_client.post(
            f"{BASE_URL}/api/expenses",
            json={
                "group_id": test_group["group_id"],
                "description": "TEST_ToDelete",
                "amount": 25.00,
                "currency": "USD",
                "category": "Others",
                "paid_by": test_user["user_id"],
                "split_type": "equal",
                "splits": []
            },
            headers=auth_headers
        )
        expense_id = create_response.json()["expense_id"]
        
        # Delete expense
        delete_response = api_client.delete(
            f"{BASE_URL}/api/expenses/{expense_id}",
            headers=auth_headers
        )
        assert delete_response.status_code == 200
        print(f"✓ Expense deleted: {expense_id}")

# ─── SETTLEMENT TESTS ─────────────────────────────────────

class TestSettlements:
    """Settlement tests"""
    
    def test_create_settlement(self, api_client, auth_headers, test_group, test_user):
        """Test creating a settlement"""
        # First add a member to settle with
        timestamp = int(datetime.now().timestamp())
        member_email = f"TEST_settler_{timestamp}@example.com"
        add_member_response = api_client.post(
            f"{BASE_URL}/api/groups/{test_group['group_id']}/members",
            json={"email": member_email},
            headers=auth_headers
        )
        # Backend lowercases emails
        member_email_lower = member_email.lower()
        member_id = next((m["user_id"] for m in add_member_response.json()["members"] if m["email"] == member_email_lower), None)
        assert member_id is not None, f"Member {member_email_lower} not found in group"
        
        # Create settlement
        response = api_client.post(
            f"{BASE_URL}/api/settlements",
            json={
                "group_id": test_group["group_id"],
                "from_user": test_user["user_id"],
                "to_user": member_id,
                "amount": 50.00,
                "currency": "USD"
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["amount"] == 50.00
        assert "settlement_id" in data
        print(f"✓ Settlement created: ${data['amount']}")
    
    def test_list_settlements(self, api_client, auth_headers, test_group):
        """Test listing settlements for a group"""
        response = api_client.get(
            f"{BASE_URL}/api/settlements?group_id={test_group['group_id']}",
            headers=auth_headers
        )
        assert response.status_code == 200
        settlements = response.json()
        assert isinstance(settlements, list)
        print(f"✓ Listed {len(settlements)} settlements")

# ─── ACTIVITY TESTS ───────────────────────────────────────

class TestActivities:
    """Activity feed tests"""
    
    def test_list_all_activities(self, api_client, auth_headers):
        """Test listing all user activities"""
        response = api_client.get(f"{BASE_URL}/api/activities", headers=auth_headers)
        assert response.status_code == 200
        activities = response.json()
        assert isinstance(activities, list)
        print(f"✓ Listed {len(activities)} activities")
    
    def test_list_group_activities(self, api_client, auth_headers, test_group):
        """Test listing activities for specific group"""
        response = api_client.get(
            f"{BASE_URL}/api/activities?group_id={test_group['group_id']}",
            headers=auth_headers
        )
        assert response.status_code == 200
        activities = response.json()
        assert isinstance(activities, list)
        # Should have at least group_created activity
        assert len(activities) > 0
        print(f"✓ Listed {len(activities)} group activities")

# ─── BALANCE TESTS ────────────────────────────────────────

class TestBalance:
    """User balance tests"""
    
    def test_get_user_balance(self, api_client, auth_headers):
        """Test getting user's overall balance"""
        response = api_client.get(f"{BASE_URL}/api/user/balance", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "total_owed" in data
        assert "total_owe" in data
        assert "net_balance" in data
        assert "by_person" in data
        assert isinstance(data["by_person"], list)
        print(f"✓ User balance: net=${data['net_balance']}, owed=${data['total_owed']}, owe=${data['total_owe']}")

# ─── UTILITY TESTS ────────────────────────────────────────

class TestUtilities:
    """Utility endpoint tests"""
    
    def test_get_categories(self, api_client):
        """Test getting expense categories"""
        response = api_client.get(f"{BASE_URL}/api/categories")
        assert response.status_code == 200
        categories = response.json()
        assert isinstance(categories, list)
        assert len(categories) > 0
        assert "Food & Drink" in categories
        print(f"✓ Retrieved {len(categories)} categories")
    
    def test_get_currencies(self, api_client):
        """Test getting supported currencies"""
        response = api_client.get(f"{BASE_URL}/api/currencies")
        assert response.status_code == 200
        currencies = response.json()
        assert isinstance(currencies, list)
        assert len(currencies) > 0
        assert any(c["code"] == "USD" for c in currencies)
        print(f"✓ Retrieved {len(currencies)} currencies")
    
    def test_root_endpoint(self, api_client):
        """Test API root endpoint"""
        response = api_client.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        print(f"✓ API root: {data['message']}")

# ─── USER TESTS ───────────────────────────────────────────

class TestUsers:
    """User management tests"""
    
    def test_search_users(self, api_client, auth_headers, test_user):
        """Test searching for users by email"""
        response = api_client.get(
            f"{BASE_URL}/api/users/search?q={test_user['email'][:5]}",
            headers=auth_headers
        )
        assert response.status_code == 200
        users = response.json()
        assert isinstance(users, list)
        print(f"✓ User search returned {len(users)} results")
    
    def test_update_profile(self, api_client, auth_headers):
        """Test updating user profile"""
        response = api_client.put(
            f"{BASE_URL}/api/users/profile",
            json={"name": "Updated Test Name", "default_currency": "EUR"},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "Updated Test Name"
        assert data["default_currency"] == "EUR"
        print(f"✓ Profile updated: {data['name']}")
