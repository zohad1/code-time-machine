def find(target, numbers):
    low = 0
    high = len(numbers) - 1
    while low <= high:
        middle = (low + high) // 2
        if numbers[middle] == target:
            return middle
        if numbers[middle] < target:
            low = middle + 1
        else:
            high = middle - 1
    return None


years = [1526, 1605, 1707, 1799, 1849, 1906, 1947, 1956, 1971, 1998]
print(find(1947, years))
print(find(1800, years))
