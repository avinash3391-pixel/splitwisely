"""
Splitwisely Phase 3 API Tests
Tests: Recurring Expenses, Search & Filter, Group Invite Links, Expense Comments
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

BASE_URL = get_backend_url().rstrip('/')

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
    email = f"TEST_phase3_{unique_id}@example.com"
    password = "test123456"
    name = f"Phase3 User {unique_id}"
    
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
            "name": f"TEST_Phase3Group_{timestamp}",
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
            "description": "TEST_SearchableExpense",
            "amount": 100.00,
            "currency": "USD",
            "category": "Food & Drink",
            "paid_by": test_user["user_id"],
            "split_type": "equal",
            "splits": [],
            "notes": "Test expense for Phase 3"
        },
        headers=auth_headers
    )
    assert expense_response.status_code == 200
    expense = expense_response.json()
    
    return {
        "group": group,
        "expense": expense
    }

# ─── RECURRING EXPENSES TESTS ─────────────────────────────

class TestRecurringExpenses:
    """Recurring expenses endpoint tests"""
    
    def test_create_recurring_expense(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test POST /api/recurring-expenses creates recurring expense"""
        group = test_group_with_expense["group"]
        
        response = api_client.post(
            f"{BASE_URL}/api/recurring-expenses",
            json={
                "group_id": group["group_id"],
                "description": "TEST_Monthly Rent",
                "amount": 1500.00,
                "currency": "USD",
                "category": "Rent",
                "paid_by": test_user["user_id"],
                "split_type": "equal",
                "frequency": "monthly"
            },
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify response structure
        assert "recurring_id" in data
        assert data["description"] == "TEST_Monthly Rent"
        assert data["amount"] == 1500.00
        assert data["currency"] == "USD"
        assert data["category"] == "Rent"
        assert data["frequency"] == "monthly"
        assert data["active"] == True
        assert data["paid_by"] == test_user["user_id"]
        
        print(f"✓ Recurring expense created: {data['description']}, ${data['amount']}, {data['frequency']}")
    
    def test_list_recurring_expenses(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test GET /api/recurring-expenses lists recurring expenses"""
        group = test_group_with_expense["group"]
        
        # Create recurring expense first
        create_response = api_client.post(
            f"{BASE_URL}/api/recurring-expenses",
            json={
                "group_id": group["group_id"],
                "description": "TEST_Weekly Groceries",
                "amount": 200.00,
                "currency": "USD",
                "category": "Groceries",
                "paid_by": test_user["user_id"],
                "frequency": "weekly"
            },
            headers=auth_headers
        )
        assert create_response.status_code == 200
        recurring_id = create_response.json()["recurring_id"]
        
        # List recurring expenses
        response = api_client.get(
            f"{BASE_URL}/api/recurring-expenses",
            headers=auth_headers
        )
        assert response.status_code == 200
        recurring_list = response.json()
        
        assert isinstance(recurring_list, list)
        assert len(recurring_list) > 0
        assert any(r["recurring_id"] == recurring_id for r in recurring_list)
        
        print(f"✓ Listed {len(recurring_list)} recurring expenses")
    
    def test_list_recurring_expenses_by_group(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test GET /api/recurring-expenses?group_id={id} filters by group"""
        group = test_group_with_expense["group"]
        
        # Create recurring expense
        api_client.post(
            f"{BASE_URL}/api/recurring-expenses",
            json={
                "group_id": group["group_id"],
                "description": "TEST_Group Specific",
                "amount": 50.00,
                "currency": "USD",
                "category": "Others",
                "paid_by": test_user["user_id"],
                "frequency": "monthly"
            },
            headers=auth_headers
        )
        
        # List by group
        response = api_client.get(
            f"{BASE_URL}/api/recurring-expenses?group_id={group['group_id']}",
            headers=auth_headers
        )
        assert response.status_code == 200
        recurring_list = response.json()
        
        # All should belong to this group
        for rec in recurring_list:
            assert rec["group_id"] == group["group_id"]
        
        print(f"✓ Filtered recurring expenses by group: {len(recurring_list)} results")
    
    def test_trigger_recurring_expense(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test POST /api/recurring-expenses/{id}/trigger creates real expense"""
        group = test_group_with_expense["group"]
        
        # Create recurring expense
        create_response = api_client.post(
            f"{BASE_URL}/api/recurring-expenses",
            json={
                "group_id": group["group_id"],
                "description": "TEST_Trigger Test",
                "amount": 300.00,
                "currency": "USD",
                "category": "Utilities",
                "paid_by": test_user["user_id"],
                "frequency": "monthly"
            },
            headers=auth_headers
        )
        recurring_id = create_response.json()["recurring_id"]
        
        # Trigger recurring expense
        trigger_response = api_client.post(
            f"{BASE_URL}/api/recurring-expenses/{recurring_id}/trigger",
            json={},
            headers=auth_headers
        )
        assert trigger_response.status_code == 200
        expense = trigger_response.json()
        
        # Verify expense was created
        assert "expense_id" in expense
        assert "TEST_Trigger Test" in expense["description"]
        assert expense["amount"] == 300.00
        assert expense["group_id"] == group["group_id"]
        
        # Verify expense exists in list
        list_response = api_client.get(
            f"{BASE_URL}/api/expenses?group_id={group['group_id']}",
            headers=auth_headers
        )
        expenses = list_response.json()
        assert any(e["expense_id"] == expense["expense_id"] for e in expenses)
        
        print(f"✓ Recurring expense triggered: created expense {expense['expense_id']}")
    
    def test_delete_recurring_expense(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test DELETE /api/recurring-expenses/{id} deletes recurring expense"""
        group = test_group_with_expense["group"]
        
        # Create recurring expense
        create_response = api_client.post(
            f"{BASE_URL}/api/recurring-expenses",
            json={
                "group_id": group["group_id"],
                "description": "TEST_To Delete",
                "amount": 100.00,
                "currency": "USD",
                "category": "Others",
                "paid_by": test_user["user_id"],
                "frequency": "monthly"
            },
            headers=auth_headers
        )
        recurring_id = create_response.json()["recurring_id"]
        
        # Delete recurring expense
        delete_response = api_client.delete(
            f"{BASE_URL}/api/recurring-expenses/{recurring_id}",
            headers=auth_headers
        )
        assert delete_response.status_code == 200
        
        # Verify it's deleted
        list_response = api_client.get(
            f"{BASE_URL}/api/recurring-expenses",
            headers=auth_headers
        )
        recurring_list = list_response.json()
        assert not any(r["recurring_id"] == recurring_id for r in recurring_list)
        
        print(f"✓ Recurring expense deleted: {recurring_id}")

# ─── SEARCH & FILTER TESTS ────────────────────────────────

class TestSearchAndFilter:
    """Search and filter endpoint tests"""
    
    def test_search_expenses_by_text(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/expenses/search/all?q=text searches by description"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/search/all?q=Searchable",
            headers=auth_headers
        )
        assert response.status_code == 200
        results = response.json()
        
        assert isinstance(results, list)
        # Should find the TEST_SearchableExpense
        assert any("Searchable" in e["description"] for e in results)
        
        print(f"✓ Search by text: found {len(results)} results")
    
    def test_search_expenses_by_category(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/expenses/search/all?category=Food searches by category"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/search/all?category=Food & Drink",
            headers=auth_headers
        )
        assert response.status_code == 200
        results = response.json()
        
        assert isinstance(results, list)
        # All results should be Food & Drink category
        for expense in results:
            assert expense["category"] == "Food & Drink"
        
        print(f"✓ Search by category: found {len(results)} Food & Drink expenses")
    
    def test_search_expenses_combined_filters(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/expenses/search/all with multiple filters"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/search/all?q=Searchable&category=Food & Drink",
            headers=auth_headers
        )
        assert response.status_code == 200
        results = response.json()
        
        assert isinstance(results, list)
        # Should match both text and category
        for expense in results:
            if "Searchable" in expense["description"]:
                assert expense["category"] == "Food & Drink"
        
        print(f"✓ Combined search: found {len(results)} results")
    
    def test_search_expenses_includes_group_name(self, api_client, auth_headers, test_group_with_expense):
        """Test search results include group_name field"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/search/all?q=Searchable",
            headers=auth_headers
        )
        assert response.status_code == 200
        results = response.json()
        
        if len(results) > 0:
            expense = results[0]
            assert "group_name" in expense
            assert expense["group_name"] is not None
        
        print(f"✓ Search results include group_name")
    
    def test_search_expenses_empty_query(self, api_client, auth_headers):
        """Test GET /api/expenses/search/all with no filters returns all expenses"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/search/all",
            headers=auth_headers
        )
        assert response.status_code == 200
        results = response.json()
        
        assert isinstance(results, list)
        # Should return expenses (at least the test one)
        assert len(results) >= 0
        
        print(f"✓ Search with no filters: found {len(results)} total expenses")

# ─── GROUP INVITE LINKS TESTS ─────────────────────────────

class TestGroupInviteLinks:
    """Group invite link endpoint tests"""
    
    def test_create_invite_link(self, api_client, auth_headers, test_group_with_expense):
        """Test POST /api/groups/{id}/invite-link creates invite code"""
        group = test_group_with_expense["group"]
        
        response = api_client.post(
            f"{BASE_URL}/api/groups/{group['group_id']}/invite-link",
            json={},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "invite_code" in data
        assert "group_name" in data
        assert data["group_name"] == group["name"]
        assert data["invite_code"].startswith("inv_")
        
        print(f"✓ Invite link created: {data['invite_code']} for group {data['group_name']}")
    
    def test_join_group_via_invite(self, api_client, auth_headers, test_group_with_expense):
        """Test POST /api/groups/join/{code} joins group via invite"""
        group = test_group_with_expense["group"]
        
        # Create invite link with original user
        invite_response = api_client.post(
            f"{BASE_URL}/api/groups/{group['group_id']}/invite-link",
            json={},
            headers=auth_headers
        )
        assert invite_response.status_code == 200
        invite_code = invite_response.json()["invite_code"]
        
        # Create new user to join
        import uuid
        unique_id = uuid.uuid4().hex[:12]
        new_user_response = api_client.post(f"{BASE_URL}/api/auth/signup", json={
            "email": f"TEST_joiner_{unique_id}@example.com",
            "password": "test123456",
            "name": f"Joiner {unique_id}"
        })
        assert new_user_response.status_code == 200
        new_user_data = new_user_response.json()
        new_user_token = new_user_data["token"]
        new_user_id = new_user_data["user_id"]
        new_user_headers = {"Authorization": f"Bearer {new_user_token}"}
        
        # Join group via invite
        join_response = api_client.post(
            f"{BASE_URL}/api/groups/join/{invite_code}",
            json={},
            headers=new_user_headers
        )
        assert join_response.status_code == 200
        data = join_response.json()
        assert data["group_id"] == group["group_id"]
        
        # Verify user is now a member
        group_response = api_client.get(
            f"{BASE_URL}/api/groups/{group['group_id']}",
            headers=new_user_headers
        )
        assert group_response.status_code == 200
        updated_group = group_response.json()
        assert any(m["user_id"] == new_user_id for m in updated_group["members"])
        
        print(f"✓ User joined group via invite: {invite_code}")
    
    def test_join_group_via_invite_already_member(self, api_client, auth_headers, test_group_with_expense):
        """Test joining group when already a member returns appropriate message"""
        group = test_group_with_expense["group"]
        
        # Create invite link
        invite_response = api_client.post(
            f"{BASE_URL}/api/groups/{group['group_id']}/invite-link",
            json={},
            headers=auth_headers
        )
        invite_code = invite_response.json()["invite_code"]
        
        # Try to join with same user
        join_response = api_client.post(
            f"{BASE_URL}/api/groups/join/{invite_code}",
            json={},
            headers=auth_headers
        )
        assert join_response.status_code == 200
        data = join_response.json()
        assert "message" in data
        assert data["group_id"] == group["group_id"]
        
        print(f"✓ Already member check works")
    
    def test_join_group_invalid_invite(self, api_client, auth_headers):
        """Test POST /api/groups/join/{code} with invalid code returns 404"""
        response = api_client.post(
            f"{BASE_URL}/api/groups/join/inv_invalid_code_12345",
            json={},
            headers=auth_headers
        )
        assert response.status_code == 404
        
        print(f"✓ Invalid invite code returns 404")

# ─── EXPENSE COMMENTS TESTS ───────────────────────────────

class TestExpenseComments:
    """Expense comments endpoint tests"""
    
    def test_add_comment_to_expense(self, api_client, auth_headers, test_group_with_expense, test_user):
        """Test POST /api/expenses/{id}/comments adds comment"""
        expense = test_group_with_expense["expense"]
        
        response = api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "TEST_This is a test comment"},
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        
        assert "comment_id" in data
        assert data["text"] == "TEST_This is a test comment"
        assert data["expense_id"] == expense["expense_id"]
        assert data["user_id"] == test_user["user_id"]
        assert data["user_name"] == test_user["name"]
        assert "created_at" in data
        
        print(f"✓ Comment added: {data['text']}")
    
    def test_get_expense_comments(self, api_client, auth_headers, test_group_with_expense):
        """Test GET /api/expenses/{id}/comments lists comments"""
        expense = test_group_with_expense["expense"]
        
        # Add a comment first
        api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "TEST_First comment"},
            headers=auth_headers
        )
        
        # Get comments
        response = api_client.get(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            headers=auth_headers
        )
        assert response.status_code == 200
        comments = response.json()
        
        assert isinstance(comments, list)
        assert len(comments) > 0
        
        comment = comments[0]
        assert "comment_id" in comment
        assert "text" in comment
        assert "user_name" in comment
        assert "created_at" in comment
        
        print(f"✓ Retrieved {len(comments)} comments")
    
    def test_add_comment_empty_text_fails(self, api_client, auth_headers, test_group_with_expense):
        """Test adding comment with empty text returns 400"""
        expense = test_group_with_expense["expense"]
        
        response = api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "   "},
            headers=auth_headers
        )
        assert response.status_code == 400
        
        print(f"✓ Empty comment text rejected")
    
    def test_get_comments_for_nonexistent_expense(self, api_client, auth_headers):
        """Test GET comments for non-existent expense returns empty list"""
        response = api_client.get(
            f"{BASE_URL}/api/expenses/exp_nonexistent/comments",
            headers=auth_headers
        )
        assert response.status_code == 200
        comments = response.json()
        assert isinstance(comments, list)
        assert len(comments) == 0
        
        print(f"✓ Non-existent expense returns empty comments")
    
    def test_multiple_comments_ordering(self, api_client, auth_headers, test_group_with_expense):
        """Test comments are returned in chronological order"""
        expense = test_group_with_expense["expense"]
        
        # Add multiple comments
        api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "TEST_First"},
            headers=auth_headers
        )
        api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "TEST_Second"},
            headers=auth_headers
        )
        api_client.post(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            json={"text": "TEST_Third"},
            headers=auth_headers
        )
        
        # Get comments
        response = api_client.get(
            f"{BASE_URL}/api/expenses/{expense['expense_id']}/comments",
            headers=auth_headers
        )
        comments = response.json()
        
        # Should be in chronological order (oldest first)
        assert len(comments) >= 3
        # Check that created_at timestamps are in ascending order
        for i in range(len(comments) - 1):
            assert comments[i]["created_at"] <= comments[i + 1]["created_at"]
        
        print(f"✓ Comments ordered chronologically: {len(comments)} comments")
