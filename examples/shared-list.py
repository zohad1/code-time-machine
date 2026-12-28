monday = ["bread", "milk"]
tuesday = monday
tuesday.append("eggs")

print("Monday:", monday)

wednesday = monday.copy()
wednesday.append("tea")

print("Monday:", monday)
print("Wednesday:", wednesday)
