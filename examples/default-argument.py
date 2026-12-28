def add_item(item, basket=[]):
    basket.append(item)
    return basket


ali = add_item("apples")
sara = add_item("dates")

print("Ali has", ali)
print("Sara has", sara)
