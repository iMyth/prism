#!/bin/bash

echo "=========================================="
echo "Legacy Tools Integration Test"
echo "=========================================="
echo ""

# Get API key
API_KEY=$(curl -s http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin"}' | jq -r '.apiKey')

echo "✓ API Key: ${API_KEY:0:20}..."
echo ""

# Test 1: List available tools
echo "Test 1: Checking available tools"
echo "----------------------------------------"
RESPONSE=$(curl -s http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "qwen3.5-flash",
    "messages": [{"role": "user", "content": "列出你当前可用的所有工具"}],
    "stream": false
  }')

echo "$RESPONSE" | jq -r '.choices[0].message.content'
echo ""

# Test 2: Try to use parse_excel
echo "Test 2: Testing parse_excel tool call"
echo "----------------------------------------"
RESPONSE=$(curl -s http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "qwen3.5-flash",
    "messages": [{"role": "user", "content": "请使用 parse_excel 工具"}],
    "stream": false
  }')

echo "$RESPONSE" | jq -r '.choices[0].message.content'
echo ""

# Test 3: Check streaming with tools
echo "Test 3: Testing streaming with tools"
echo "----------------------------------------"
curl -s http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer $API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "qwen3.5-flash",
    "messages": [{"role": "user", "content": "你有 parse_excel 工具吗？"}],
    "stream": true
  }' | grep -o '"content":"[^"]*"' | head -5 | sed 's/"content":"\(.*\)"/\1/'
echo ""
echo ""

echo "=========================================="
echo "All tests completed!"
echo "=========================================="
